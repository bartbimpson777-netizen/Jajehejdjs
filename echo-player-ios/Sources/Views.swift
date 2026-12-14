import SwiftUI
import WebKit

// MARK: - Оформление

extension View {
    func surface(_ radius: CGFloat) -> some View {
        background(Color.white.opacity(0.085), in: RoundedRectangle(cornerRadius: radius, style: .continuous))
    }
}

struct CoverView: View {
    var url: String?
    var size: CGFloat
    var radius: CGFloat = 8
    var round = false

    var body: some View {
        AsyncImage(url: URL(string: url ?? "")) { phase in
            if let img = phase.image {
                img.resizable().scaledToFill()
            } else {
                ZStack {
                    Color.white.opacity(0.08)
                    Image(systemName: "music.note").foregroundColor(.white.opacity(0.4))
                }
            }
        }
        .frame(width: size, height: size)
        .clipShape(RoundedRectangle(cornerRadius: round ? size / 2 : radius, style: .continuous))
    }
}

func fmtTime(_ s: Double) -> String {
    guard s.isFinite, s > 0 else { return "0:00" }
    let t = Int(s)
    return String(format: "%d:%02d", t / 60, t % 60)
}

// MARK: - Корень

struct RootView: View {
    @EnvironmentObject var look: Look
    @EnvironmentObject var p: Player

    var body: some View {
        ZStack {
            Color.black.ignoresSafeArea()
            TabView(selection: $p.tab) {
                NavigationStack { WaveView().toolbar(.hidden,for:.navigationBar) }.tabItem { Label("Главная", systemImage: "house.fill") }.tag(1)
                SearchView().tabItem { Label("Поиск", systemImage: "magnifyingglass") }.tag(2)
                LibraryView().tabItem { Label("Музыка", systemImage: "music.note.list") }.tag(3)
                ProfileView().tabItem { Label("Профиль", systemImage: "person.fill") }.tag(4)
            }
            .tint(Color(hex:look.accent))
            .sheet(isPresented:$p.fullPlayer) {
                NowPlayingView().background(Aurora().ignoresSafeArea()).foregroundColor(.white)
                    .buttonStyle(.plain).presentationDragIndicator(.hidden)
            }
        }
        .overlay(alignment: .top) {
            if let t = p.toastText {
                Text(t)
                    .font(.footnote)
                    .multilineTextAlignment(.center)
                    .padding(.horizontal, 16).padding(.vertical, 10)
                    .background(Color(white: 0.14), in: Capsule())
                    .padding(.horizontal, 24).padding(.top, 8)
                    .transition(.opacity)
            }
        }
        .sheet(isPresented: $p.showLogin) {
            NavigationStack {
                LoginWebView { token in Task { await p.completeLogin(token: token) } }
                    .navigationTitle("Вход через Яндекс")
                    .navigationBarTitleDisplayMode(.inline)
                    .toolbar { ToolbarItem(placement: .cancellationAction) { Button("Закрыть") { p.showLogin = false } } }
            }
        }
    }
}

// MARK: - Вход (OAuth: токен приходит во фрагменте адреса после редиректа)

struct LoginWebView: UIViewRepresentable {
    var onToken: (String) -> Void

    func makeCoordinator() -> Coordinator { Coordinator(onToken) }

    func makeUIView(context: Context) -> WKWebView {
        let w = WKWebView(frame: .zero)
        w.navigationDelegate = context.coordinator
        if let u = URL(string: "https://oauth.yandex.ru/authorize?response_type=token&client_id=\(YandexAPI.clientID)") {
            w.load(URLRequest(url: u))
        }
        return w
    }

    func updateUIView(_ uiView: WKWebView, context: Context) {}

    final class Coordinator: NSObject, WKNavigationDelegate {
        let callback: (String) -> Void
        var done = false
        init(_ cb: @escaping (String) -> Void) { callback = cb }

        func check(_ url: URL?) {
            guard !done, let s = url?.absoluteString, let r = s.range(of: "access_token=") else { return }
            let tok = String(s[r.upperBound...].prefix { $0 != "&" })
            guard !tok.isEmpty else { return }
            done = true
            callback(tok.removingPercentEncoding ?? tok)
        }

        func webView(_ webView: WKWebView, decidePolicyFor navigationAction: WKNavigationAction,
                     decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
            check(navigationAction.request.url)
            decisionHandler(.allow)
        }
        func webView(_ webView: WKWebView, didCommit navigation: WKNavigation!) { check(webView.url) }
        func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) { check(webView.url) }
        func webView(_ webView: WKWebView, didReceiveServerRedirectForProvisionalNavigation navigation: WKNavigation!) { check(webView.url) }
    }
}

// MARK: - Экран плеера

struct NowPlayingView: View {
    @EnvironmentObject var look: Look
    @EnvironmentObject var community: Community
    @State private var customize = false
    @EnvironmentObject var p: Player
    @State private var lyrics = false
    @Environment(\.accessibilityReduceMotion) private var reduce
    @State private var dragging = false
    @State private var dragValue = 0.0

    var body: some View {
        GeometryReader { geo in
            let cover = min(geo.size.width - 52, max(95, geo.size.height - 360), geo.size.height * 0.51) * look.scale
            VStack(spacing: 12) {
                HStack {
                    Button { p.fullPlayer = false } label: { Image(systemName: "chevron.down").frame(width: 44, height: 44) }
                    Spacer()
                    Text(badge).font(.subheadline.weight(.medium))
                    Spacer()
                    Menu {
                        Button("Оформление") { customize = true }
                        if let t = p.current {
                            Button("Закрепить в профиле") { community.profile.favorite = EchoSong(id:t.id,title:t.title,artist:t.artist) }
                        }
                        Button(p.shuffle ? "По порядку" : "Перемешать") { p.toggleShuffle() }
                        Button(p.repeatMode == .off ? "Повторить всё" : p.repeatMode == .all ? "Повторять трек" : "Убрать повтор") { p.cycleRepeat() }
                        Section("Таймер сна") {
                        ForEach([15,30,45,60], id: \.self) { m in
                            Button("Через \(m) мин") { p.sleepAfter(m) }
                        }
                        if p.sleepUntil != nil { Button("Отменить таймер") { p.sleepAfter(0) } }
                        }
                    } label: {
                        Image(systemName: "ellipsis").frame(width: 44, height: 44)
                    }
                }
                if lyrics {
                    titles
                    Lyrics().frame(maxHeight: .infinity)
                } else {
                    Spacer(minLength: 0)
                    if look.artwork { coverView(cover)
                        .id(p.current?.id)
                        .scaleEffect(p.isPlaying ? 1 : 0.91)
                        .animation(reduce || !look.motion ? nil : .spring(response: 0.48, dampingFraction: 0.76), value: p.isPlaying)
                        .gesture(DragGesture(minimumDistance: 50).onEnded { v in
                            if v.translation.width < -50 { p.next() }
                            if v.translation.width > 50 { p.prev() }
                        }) }
                    Spacer(minLength: 0)
                    titles
                }
                seekBar
                controls
                HStack {
                    Button { withAnimation(reduce || !look.motion ? nil : .easeInOut) { lyrics.toggle() } } label: {
                        Label(lyrics ? "Обложка" : "Текст", systemImage: lyrics ? "photo" : "quote.bubble")
                    }
                    Spacer()
                    if let end = p.sleepUntil { Text(end, style: .timer).monospacedDigit() }
                    Spacer()
                    Button { showQueue = true } label: { Label("Очередь", systemImage: "list.bullet") }
                }.font(.subheadline).padding(.vertical, 12)
            }
            .padding(.horizontal, 22).padding(.bottom, 10)
            .animation(reduce || !look.motion ? nil : .easeInOut(duration:0.4),value:p.current?.id)
            .sheet(isPresented:$customize) { NavigationStack { AppearanceView() } }
            .sheet(isPresented: $showQueue) {
                NavigationStack { QueueView() }.presentationDragIndicator(.visible)
            }
        }
    }
    @State private var showQueue = false

    @ViewBuilder private func coverView(_ size: CGFloat) -> some View {
        Group {
            if let img = p.coverImage {
                Image(uiImage: img).resizable().scaledToFill()
            } else {
                ZStack {
                    LinearGradient(colors:[Color(hex:look.first),Color(hex:look.second)],startPoint:.topLeading,endPoint:.bottomTrailing)
                    Image(systemName: "waveform").font(.system(size: 74)).foregroundColor(.white.opacity(0.3))
                }
            }
        }
        .frame(width: size, height: size)
        .clipShape(RoundedRectangle(cornerRadius: look.radius, style: .continuous))
    }

    private var badge: String {
        guard let t = p.current else { return "" }
        let base = p.mode == .wave ? "Моя волна" : "Яндекс Музыка"
        if t.independent { return "Echo · Релиз" }
        return p.viaSC ? base + " · SoundCloud (замена)" : base
    }

    private var titles: some View {
        HStack(alignment: .top) {
            VStack(alignment: .leading, spacing: 4) {
                Text(p.current?.title ?? "Echo Player")
                    .font(.system(size: 26, weight: .bold, design: look.rounded ? .rounded : .default)).lineLimit(1)
                Text(p.current == nil ? "Запустите Мою волну" : (p.current?.artist ?? ""))
                    .font(.system(size: 17)).foregroundColor(.white.opacity(0.55)).lineLimit(1)
            }
            Spacer()
            if let t = p.current, !t.independent {
                Button {
                    if p.user == nil { p.fullPlayer = false; p.showLogin = true }
                    else { Task { await p.toggleLike(t) } }
                } label: {
                    Image(systemName: p.liked.contains(t.id) ? "heart.fill" : "heart")
                        .font(.system(size: 22))
                        .foregroundColor(p.liked.contains(t.id) ? Color(hex:look.accent) : .white)
                        .padding(.top, 18)
                }
            }
        }
    }

    private var seekBar: some View {
        VStack(spacing: 2) {
            Slider(value: Binding(get: { dragging ? dragValue : p.position },
                                  set: { dragValue = $0 }),
                   in: 0...max(p.duration, 1)) { editing in
                dragging = editing
                if !editing { p.seek(to: dragValue) }
            }
            .tint(.white)
            HStack {
                Text(fmtTime(dragging ? dragValue : p.position))
                Spacer()
                Text(fmtTime(p.duration))
            }
            .font(.caption).foregroundColor(.white.opacity(0.55)).monospacedDigit()
        }
    }

    private var controls: some View {
        HStack(spacing: 0) {
            ctl("backward.fill") { p.prev() }
            Button { p.togglePlay() } label: {
                Image(systemName: p.isPlaying ? "pause.fill" : "play.fill")
                    .font(.system(size: 38)).frame(width: 70, height: 64)
            }

            ctl("forward.fill") { p.next() }
        }
        .foregroundColor(.white)
    }

    private func ctl(_ icon: String, on: Bool = false, action: @escaping () -> Void) -> some View {
        Button(action: action) {
            Image(systemName: icon).font(.system(size: 27)).frame(maxWidth: .infinity, minHeight: 48)
                .foregroundColor(on ? .yellow : .white.opacity(0.8))
        }
    }
}

// MARK: - Мини-плеер

struct MiniPlayer: View {
    @EnvironmentObject var p: Player

    var body: some View {
        if let t = p.current {
            HStack(spacing: 12) {
                CoverView(url: t.cover, size: 40)
                VStack(alignment: .leading, spacing: 1) {
                    Text(t.title).font(.subheadline).lineLimit(1)
                    Text(t.artist).font(.caption).foregroundColor(.white.opacity(0.55)).lineLimit(1)
                }
                Spacer()
                Button { p.togglePlay() } label: { Image(systemName: p.isPlaying ? "pause.fill" : "play.fill").font(.title3) }
                Button { p.next() } label: { Image(systemName: "forward.fill").font(.title3) }
            }
            .padding(10)
            .background(LinearGradient(colors:[p.c1,p.c2],startPoint:.leading,endPoint:.trailing),in:RoundedRectangle(cornerRadius:16))
            .padding(.horizontal, 12).padding(.bottom, 6)
            .foregroundColor(.white)
            .onTapGesture { p.fullPlayer = true }
        }
    }
}

extension View {
    func miniPlayerInset() -> some View { safeAreaInset(edge: .bottom) { MiniPlayer() } }
}

// MARK: - Списки треков

enum ListSource {
    case tracks([Track])
    case refs([String])
}

@MainActor
final class TrackListModel: ObservableObject {
    @Published var tracks: [Track] = []
    @Published var loading = true
    @Published var error: String?
    private var refs: [String] = []
    private var pos = 0
    private var started = false
    private var busy = false
    private let source: () async throws -> ListSource

    init(source: @escaping () async throws -> ListSource) { self.source = source }

    func start() async {
        guard !started else { return }
        started = true
        do {
            switch try await source() {
            case .tracks(let t): tracks = t
            case .refs(let r): refs = r; await loadMore()
            }
        } catch { self.error = error.localizedDescription }
        loading = false
    }

    func loadMore() async {
        guard !busy, pos < refs.count else { return }
        busy = true
        defer { busy = false }
        let chunk = Array(refs[pos..<min(pos + 100, refs.count)])
        pos += chunk.count
        if let t = try? await YandexAPI.shared.tracks(chunk) { tracks.append(contentsOf: t) }
    }

    var hasMore: Bool { pos < refs.count }
}

struct TrackRow: View {
    @EnvironmentObject var community: Community
    @EnvironmentObject var p: Player
    var track: Track

    var body: some View {
        HStack(spacing: 12) {
            CoverView(url: track.cover, size: 46)
            VStack(alignment: .leading, spacing: 2) {
                Text(track.title).font(.body).lineLimit(1)
                Text(track.artist + (!track.available && p.scFallback ? " · через SoundCloud" : ""))
                    .font(.footnote).foregroundColor(.white.opacity(0.55)).lineLimit(1)
            }
            Spacer()
            if p.liked.contains(track.id) { Image(systemName: "heart.fill").font(.footnote).foregroundColor(Color(red: 1, green: 0.35, blue: 0.48)) }
            Text(fmtTime(track.duration)).font(.caption).foregroundColor(.white.opacity(0.45)).monospacedDigit()
        }
        .opacity(p.canPlay(track) ? 1 : 0.4)
        .contentShape(Rectangle())
        .contextMenu {
            Button {
                community.profile.favorite = EchoSong(id:track.id,title:track.title,artist:track.artist)
                p.toast("Закреплено в профиле")
            } label: { Label("Закрепить в профиле",systemImage:"pin") }
            Button { p.enqueueNext(track) } label: { Label("Играть следующим", systemImage: "text.insert") }
            if !track.independent { Button { Task { await p.toggleLike(track) } } label: {
                Label(p.liked.contains(track.id) ? "Убрать из избранного" : "В избранное", systemImage: "heart")
            } }
        }
    }
}

struct TrackListView: View {
    @EnvironmentObject var p: Player
    @StateObject private var model: TrackListModel
    var title: String

    init(title: String, source: @escaping () async throws -> ListSource) {
        self.title = title
        _model = StateObject(wrappedValue: TrackListModel(source: source))
    }

    var body: some View {
        List {
            if model.loading {
                HStack { Spacer(); ProgressView(); Spacer() }.listRowBackground(Color.clear)
            }
            if let e = model.error {
                Text(e).foregroundColor(.white.opacity(0.6)).listRowBackground(Color.clear)
            }
            ForEach(Array(model.tracks.enumerated()), id: \.offset) { i, t in
                TrackRow(track: t)
                    .listRowBackground(Color.clear)
                    .onTapGesture {
                        let ok = model.tracks.filter { p.canPlay($0) }
                        p.setQueue(ok, start: ok.firstIndex(where: { $0.id == t.id }) ?? 0)
                    }
                    .onAppear { if i >= model.tracks.count - 8 && model.hasMore { Task { await model.loadMore() } } }
            }
            if !model.loading && model.error == nil && model.tracks.isEmpty {
                Text("Здесь пока пусто").foregroundColor(.white.opacity(0.5)).listRowBackground(Color.clear)
            }
        }
        .listStyle(.plain)
        .scrollContentBackground(.hidden)
        .navigationTitle(title)
        .toolbar {
            ToolbarItemGroup(placement: .navigationBarTrailing) {
                Button { p.playAll(model.tracks, shuffled: false) } label: { Image(systemName: "play.fill") }
                Button { p.playAll(model.tracks, shuffled: true) } label: { Image(systemName: "shuffle") }
            }
        }
        .task { await model.start() }
        .miniPlayerInset()
    }
}

struct LoginPrompt: View {
    @EnvironmentObject var p: Player
    var text: String

    var body: some View {
        VStack(spacing: 16) {
            Image(systemName: "person.crop.circle.badge.questionmark").font(.system(size: 48)).foregroundColor(.white.opacity(0.4))
            Text(text).multilineTextAlignment(.center).foregroundColor(.white.opacity(0.6))
            Button("Войти через Яндекс") { p.showLogin = true }
                .padding(.horizontal, 22).padding(.vertical, 12).surface(14)
        }
        .padding(32)
        .frame(maxWidth: .infinity, maxHeight: .infinity)
    }
}

// MARK: - Библиотека

struct QueueView: View {
    @EnvironmentObject var p: Player

    var body: some View {
        List {
            ForEach(Array(p.queue.enumerated()), id: \.offset) { i, t in
                TrackRow(track: t)
                    .listRowBackground(i == p.index ? Color.white.opacity(0.12) : Color.clear)
                    .onTapGesture { p.play(index: i) }
            }
            .onDelete { p.removeFromQueue(at: $0) }
            if p.queue.isEmpty { Text("Очередь пуста").foregroundColor(.white.opacity(0.5)).listRowBackground(Color.clear) }
        }
        .listStyle(.plain)
        .scrollContentBackground(.hidden)
        .navigationTitle("Очередь")
        .toolbar { Button("Очистить") { p.clearQueue() } }
        .miniPlayerInset()
    }
}

struct LibraryView: View {
    @EnvironmentObject var p: Player

    var body: some View {
        NavigationStack {
            List {
                Section("Моя музыка") {
                    NavigationLink { ImportView() } label: { Label("Перенести плейлист", systemImage: "square.and.arrow.down") }
                    NavigationLink { ServicesView() } label: { Label("Сервисы", systemImage: "headphones") }
                    NavigationLink { ProfileSearch() } label: { Label("Люди в Echo",systemImage:"person.2") }
                    NavigationLink { TrackListView(title: "История") { .tracks(p.history) } }
                        label: { Label("История", systemImage: "clock") }
                    NavigationLink { QueueView() } label: { Label("Очередь", systemImage: "list.bullet") }
                }
                if !p.mixes.isEmpty {
                    Section("Перенесённые") {
                        ForEach(p.mixes) { mix in
                            NavigationLink { TrackListView(title: mix.title) { .tracks(mix.tracks) } } label: {
                                HStack { CoverView(url: mix.tracks.first?.cover, size: 44); Text(mix.title); Spacer(); Text(String(mix.tracks.count)).foregroundStyle(.secondary) }
                            }
                        }.onDelete { p.mixes.remove(atOffsets: $0) }
                    }
                }
                Section("Яндекс Музыка") {
                    if p.user == nil {
                        Button("Войти через Яндекс") { p.showLogin = true }
                    } else {
                        NavigationLink { TrackListView(title: "Избранное") { .refs(try await p.api.likedRefs()) } }
                            label: { Label("Избранное", systemImage: "heart.fill") }
                        NavigationLink { PlaylistsView() } label: { Label("Плейлисты", systemImage: "square.grid.2x2") }
                    }
                }
            }
            .scrollContentBackground(.hidden)
            .navigationTitle("Библиотека")
            .miniPlayerInset()
        }
    }
}

struct PlaylistsView: View {
    @EnvironmentObject var p: Player
    @State private var items: [PlaylistInfo] = []
    @State private var loading = true

    var body: some View {
        List {
            if loading { HStack { Spacer(); ProgressView(); Spacer() }.listRowBackground(Color.clear) }
            ForEach(items) { pl in
                NavigationLink {
                    TrackListView(title: pl.title) { .refs(try await p.api.playlistRefs(uid: pl.uid, kind: pl.kind)) }
                } label: {
                    HStack(spacing: 12) {
                        CoverView(url: pl.cover, size: 48)
                        VStack(alignment: .leading) {
                            Text(pl.title).lineLimit(1)
                            Text("\(pl.count) треков").font(.footnote).foregroundColor(.white.opacity(0.5))
                        }
                    }
                }
                .listRowBackground(Color.clear)
            }
        }
        .listStyle(.plain)
        .scrollContentBackground(.hidden)
        .navigationTitle("Плейлисты")
        .task {
            items = (try? await p.api.playlists()) ?? []
            loading = false
        }
        .miniPlayerInset()
    }
}

// MARK: - Моя волна

struct WaveView: View {
    @EnvironmentObject var c: Community
    @EnvironmentObject var look: Look
    @EnvironmentObject var p: Player
    private let typeNames = ["activity": "Занятие", "mood": "Настроение", "genre": "Жанр", "epoch": "Эпоха",
                             "local": "Местное", "personal": "Для вас", "author": "Исполнители"]

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 18) {
                HStack {
                    Image(systemName: "waveform").font(.title2).foregroundColor(Color(hex:look.accent))
                    Text("ECHO").font(.headline).tracking(4)
                    Spacer()
                    Button { p.tab = 4 } label: { Avatar(profile:c.profile,size:36) }
                }
                if look.wave { WaveStage().buttonStyle(.plain) }
                if !p.mixes.isEmpty {
                    Text("Ваши подборки").font(.title2.bold())
                    ScrollView(.horizontal,showsIndicators:false) {
                        HStack(spacing:14) {
                            ForEach(p.mixes) { mix in
                                Button { p.playAll(mix.tracks,shuffled:false) } label: {
                                    VStack(alignment:.leading) {
                                        CoverView(url:mix.tracks.first?.cover,size:145,radius:14)
                                        Text(mix.title).font(.headline).lineLimit(1)
                                    }.frame(width:145)
                                }.buttonStyle(.plain)
                            }
                        }
                    }
                }
                if look.recent && !p.history.isEmpty {
                    Text("Недавно слушали").font(.title2.bold())
                    ScrollView(.horizontal, showsIndicators: false) {
                        HStack(spacing: 14) {
                            ForEach(p.history.prefix(12)) { t in
                                Button { p.setQueue([t], start: 0) } label: {
                                    VStack(alignment:.leading) {
                                        CoverView(url:t.cover,size:135,radius:14)
                                        Text(t.artist).font(.headline).lineLimit(1)
                                        Text(t.title).font(.caption).lineLimit(1).foregroundStyle(.secondary)
                                    }.frame(width:135)
                                }
                            }
                        }
                    }
                }
                if look.collections { HomeCollections() }
                let groups = Dictionary(grouping: p.stations.filter { $0.id != YandexAPI.waveID }, by: { $0.type })
                ForEach(groups.keys.sorted(), id: \.self) { type in
                    Text(typeNames[type] ?? type).font(.headline).padding(.top, 4)
                    LazyVGrid(columns: [GridItem(.adaptive(minimum: 110), spacing: 8)], alignment: .leading, spacing: 8) {
                        ForEach(groups[type] ?? []) { s in
                            Button { Task { await p.startWave(s.id) } } label: {
                                Text(s.name).font(.subheadline).lineLimit(1)
                                    .padding(.horizontal, 12).padding(.vertical, 9)
                                    .frame(maxWidth: .infinity).surface(18)
                            }
                            .foregroundColor(.white)
                        }
                    }
                }
            }.padding(18).buttonStyle(.plain)
        }
        .safeAreaInset(edge:.bottom) { if !look.wave { MiniPlayer() } }
        .task(id: p.user?.uid) { await p.loadStations() }
    }
}

// MARK: - Поиск

struct SearchView: View {
    @EnvironmentObject var p: Player
    @State private var text = ""
    @State private var result = SearchResult()
    @State private var busy = false
    @State private var task: Task<Void, Never>?

    var body: some View {
        NavigationStack {
            Group {
                if p.user == nil {
                    LoginPrompt(text: "Войдите в Яндекс, чтобы искать по каталогу Яндекс Музыки.")
                } else {
                    List {
                        if busy { HStack { Spacer(); ProgressView(); Spacer() }.listRowBackground(Color.clear) }
                        ForEach(result.cards) { c in
                            NavigationLink {
                                destination(c)
                            } label: {
                                HStack(spacing: 12) {
                                    CoverView(url: c.cover, size: 46, round: c.kind == .artist)
                                    VStack(alignment: .leading) {
                                        Text(c.title).lineLimit(1)
                                        Text(c.sub).font(.footnote).foregroundColor(.white.opacity(0.5)).lineLimit(1)
                                    }
                                }
                            }
                            .listRowBackground(Color.clear)
                        }
                        ForEach(Array(result.tracks.enumerated()), id: \.offset) { _, t in
                            TrackRow(track: t)
                                .listRowBackground(Color.clear)
                                .onTapGesture {
                                    let ok = result.tracks.filter { p.canPlay($0) }
                                    p.setQueue(ok, start: ok.firstIndex(where: { $0.id == t.id }) ?? 0)
                                }
                        }
                    }
                    .listStyle(.plain)
                    .scrollContentBackground(.hidden)
                    .searchable(text: $text, prompt: "Треки, исполнители, альбомы")
                    .onChange(of: text) { q in schedule(q) }
                }
            }
            .navigationTitle("Поиск")
            .miniPlayerInset()
        }
    }

    @ViewBuilder private func destination(_ c: Card) -> some View {
        switch c.kind {
        case .artist: TrackListView(title: c.title) { .tracks(try await p.api.artistTracks(c.key)) }
        case .album: TrackListView(title: c.title) { .tracks(try await p.api.albumTracks(c.key)) }
        case .playlist:
            TrackListView(title: c.title) {
                let parts = c.key.split(separator: ":").map(String.init)
                return .refs(try await p.api.playlistRefs(uid: parts.first ?? "", kind: parts.last ?? ""))
            }
        }
    }

    private func schedule(_ q: String) {
        task?.cancel()
        let query = q.trimmingCharacters(in: .whitespaces)
        if query.isEmpty { result = SearchResult(); busy = false; return }
        task = Task {
            try? await Task.sleep(nanoseconds: 400_000_000)
            if Task.isCancelled { return }
            busy = true
            do {
                let r = try await p.api.search(query)
                if !Task.isCancelled { result = r }
            } catch {
                if !Task.isCancelled { p.toast(error.localizedDescription) }
            }
            busy = false
        }
    }
}

// MARK: - Настройки

struct SettingsView: View {
    @EnvironmentObject var p: Player

    var body: some View {
        Form {
                Section("Звук") {
                    Picker("Качество потока", selection: $p.quality) {
                        Text("Высокое").tag("high")
                        Text("Экономное").tag("low")
                    }
                }
                Section {
                    Toggle("Недоступные в Яндексе — через SoundCloud", isOn: $p.scFallback)
                    TextField("client_id SoundCloud (необязательно)", text: $p.scClientID)
                        .textInputAutocapitalization(.never)
                        .autocorrectionDisabled()
                } header: {
                    Text("SoundCloud")
                } footer: {
                    Text("Если client_id не задан, приложение попробует получить его со страницы soundcloud.com. Это неофициальный способ и он может перестать работать.")
                }
                Section("История") {
                    Button("Очистить историю", role: .destructive) { p.clearHistory() }
                }
            }
            .scrollContentBackground(.hidden)
            .navigationTitle("Настройки звука")
    }
}
