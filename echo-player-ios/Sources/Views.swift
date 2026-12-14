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
                FriendsView().tabItem { Label("Друзья",systemImage:"person.2.fill") }.tag(5)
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
            let cover = min(geo.size.width - 66, max(95, geo.size.height - 405), geo.size.height * 0.51) * look.scale
            VStack(spacing: 12) {
                HStack {
                    Button { p.fullPlayer = false } label: { Image(systemName: "chevron.down").frame(width: 44, height: 44) }
                    Spacer()
                    Text(look.source ? badge : "ECHO").font(.caption.bold()).tracking(1.6).textCase(.uppercase)
                    Spacer()
                    Menu {
                        Button("Настройки") { customize = true }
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
                VStack(spacing:8) {
                    seekBar
                    controls
                }
                .padding(.horizontal,16).padding(.vertical,10)
                .background(Color.black.opacity(look.panel),in:RoundedRectangle(cornerRadius:28,style:.continuous))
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
        let base = p.mode == .wave ? "Орбита" : "Яндекс Музыка"
        if t.independent { return "Echo · Релиз" }
        return p.viaSC ? base + " · SoundCloud (замена)" : base
    }

    private var titles: some View {
        HStack(alignment:.center) {
            if look.centered { Spacer(minLength:40) }
            VStack(alignment:look.centered ? .center : .leading,spacing:5) {
                Text(p.current?.title ?? "Echo Player")
                    .font(.system(size: look.titleSize, weight: .bold, design: look.rounded ? .rounded : .default)).lineLimit(1)
                Text(p.current == nil ? "Запустите Орбиту" : (p.current?.artist ?? ""))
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
                        .frame(width:40,height:40)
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
            .tint(Color(hex:look.accent))
            HStack {
                Text(fmtTime(dragging ? dragValue : p.position))
                Spacer()
                Text(look.remaining ? "−"+fmtTime(p.duration-p.position) : fmtTime(p.duration))
            }
            .font(.caption).foregroundColor(.white.opacity(0.55)).monospacedDigit()
        }
    }

    private var controls: some View {
        HStack(spacing: 0) {
            ctl("backward.end.fill") { p.prev() }
            Button { p.togglePlay() } label: {
                Image(systemName: p.isPlaying ? "pause.fill" : "play.fill")
                    .font(.system(size:25)).frame(width:62,height:62)
                    .foregroundColor(look.filled ? .black : .white)
                    .background(look.filled ? Color(hex:look.accent) : .clear,in:Circle())
            }

            ctl("forward.end.fill") { p.next() }
        }
        .foregroundColor(.white)
    }

    private func ctl(_ icon: String, on: Bool = false, action: @escaping () -> Void) -> some View {
        Button(action: action) {
            Image(systemName: icon).font(.system(size: 22)).frame(maxWidth: .infinity, minHeight: 48)
                .foregroundColor(on ? .yellow : .white.opacity(0.8))
        }
    }
}

// MARK: - Мини-плеер

struct MiniPlayer: View {
    @EnvironmentObject var p: Player
    @EnvironmentObject var look: Look
    var body: some View {
        if let t = p.current {
            HStack(spacing:8) {
                Button { p.fullPlayer = true } label: {
                    HStack(spacing:12) {
                        CoverView(url:t.cover,size:42,radius:10)
                        VStack(alignment:.leading,spacing:3) {
                            Text(t.title).font(.subheadline.bold())
                            Text(t.artist).font(.caption).foregroundColor(.white.opacity(0.7))
                        }.lineLimit(1)
                        Spacer()
                    }.contentShape(Rectangle())
                }
                Button { p.togglePlay() } label: { Image(systemName:p.isPlaying ? "pause.fill" : "play.fill").frame(width:40,height:44) }
                Button { p.next() } label: { Image(systemName:"forward.fill").frame(width:40,height:44) }
            }.font(.title3).buttonStyle(.plain).foregroundColor(.white).padding(10)
            .background(Color(white:0.115))
            .overlay(alignment:.bottomLeading) {
                GeometryReader { g in
                    Color(hex:look.accent).frame(width:g.size.width*min(1,max(0,p.position/max(1,p.duration))))
                }.frame(height:3)
            }
            .clipShape(RoundedRectangle(cornerRadius:16,style:.continuous))
            .padding(.horizontal,12).padding(.vertical,6).background(Color.black)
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

// MARK: - Орбита

struct WaveView: View {
    @EnvironmentObject var c: Community
    @EnvironmentObject var look: Look
    @EnvironmentObject var p: Player
    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 18) {
                HStack {
                    Image(systemName: "waveform").font(.title2).foregroundColor(Color(hex:look.accent))
                    Text("ECHO").font(.headline).tracking(4)
                    Spacer()
                    Button { p.tab = 4 } label: { Avatar(profile:c.profile,size:36) }
                }
                Recommendations()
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
                if look.collections { HomeCollections() }
            }.padding(18).buttonStyle(.plain)
        }
        .miniPlayerInset()
        .task(id: p.user?.uid) { await p.loadStations() }
    }
}

// MARK: - Поиск

struct SearchView: View {
    @EnvironmentObject var p: Player
    @EnvironmentObject var look: Look
    @Environment(\.accessibilityReduceMotion) private var reduce
    @State private var text = ""
    @State private var result = SearchResult()
    @State private var suggestions = [Track]()
    @State private var recent = UserDefaults.standard.stringArray(forKey:"echo.queries") ?? []
    @State private var busy = false
    @State private var failed = false
    @AppStorage("echo.smart") private var smart = true
    private var query: String { text.trimmingCharacters(in:.whitespacesAndNewlines) }

    var body: some View {
        NavigationStack {
            VStack(spacing:12) {
                HStack {
                    Image(systemName:"magnifyingglass").foregroundStyle(.secondary)
                    TextField("Трек, артист или альбом",text:$text)
                        .submitLabel(.search).onSubmit { remember() }
                    if !text.isEmpty {
                        Button { text = "" } label: { Image(systemName:"xmark.circle.fill") }
                    }
                    Button { smart.toggle() } label: {
                        Image(systemName:"sparkles").foregroundColor(smart ? Color(hex:look.accent) : .secondary)
                    }.accessibilityLabel(smart ? "Отключить похожие песни" : "Включить похожие песни")
                }.padding(15).surface(18).padding(.horizontal)
                if query.isEmpty { recents }
                else if p.user == nil { LoginPrompt(text:"Войдите для поиска по Яндекс Музыке") }
                else if busy { ProgressView().frame(maxHeight:.infinity) }
                else { results }
            }.navigationTitle("Поиск").miniPlayerInset()
                .task(id:query+"|"+String(smart)+"|"+(p.user?.uid ?? "")) { await search() }
                .animation(reduce || !look.motion ? nil : .easeInOut(duration:0.25),value:suggestions)
        }
    }

    @ViewBuilder private var recents: some View {
        if recent.isEmpty {
            VStack(spacing:15) {
                Image(systemName:"music.note").font(.system(size:46)).foregroundColor(Color(hex:look.accent))
                Text("Найдите свой первый трек").font(.title3.bold())
                Text("Введите название песни или имя артиста").font(.subheadline).foregroundStyle(.secondary)
            }.frame(maxHeight:.infinity)
        } else {
            List {
                Section {
                    ForEach(recent,id:\.self) { term in
                        Button { text = term } label: { Label(term,systemImage:"clock").foregroundColor(.white) }
                    }.onDelete { recent.remove(atOffsets:$0); save() }
                } header: {
                    HStack {
                        Text("Недавние запросы")
                        Spacer()
                        Button("Очистить") { recent = []; save() }
                    }
                }
            }.listStyle(.plain)
        }
    }
    private var results: some View {
        List {
            if let first = result.tracks.first {
                TrackRow(track:first).onTapGesture { play(first) }
                if !suggestions.isEmpty {
                    SongShelf(title:"Похожие по звучанию",tracks:suggestions,onSelect:remember).padding(.vertical,8)
                }
                ForEach(Array(result.tracks.dropFirst()),id:\.id) { track in
                    TrackRow(track:track).onTapGesture { play(track) }
                }
            }
            ForEach(result.cards) { card in
                NavigationLink { destination(card).onAppear { remember() } } label: {
                    HStack {
                        CoverView(url:card.cover,size:46,round:card.kind == .artist)
                        VStack(alignment:.leading) {
                            Text(card.title).lineLimit(1)
                            Text(card.sub).font(.footnote).foregroundStyle(.secondary)
                        }
                    }
                }
            }
            if result.cards.isEmpty && result.tracks.isEmpty { Text(failed ? "Не удалось выполнить поиск" : "Ничего не найдено") }
        }.listStyle(.plain).scrollDismissesKeyboard(.interactively)
    }
    private func play(_ track:Track) {
        remember()
        let tracks = result.tracks.filter { p.canPlay($0) }
        if let index = tracks.firstIndex(of:track) { p.setQueue(tracks,start:index) }
    }
    private func save() { UserDefaults.standard.set(recent,forKey:"echo.queries") }
    private func remember() {
        guard !query.isEmpty else { return }
        recent.removeAll { $0.lowercased() == query.lowercased() }
        recent = Array(([query]+recent).prefix(15))
        save()
    }
    private func search() async {
        let key = query
        suggestions = []; result = SearchResult(); failed = false; busy = false
        guard !key.isEmpty, p.user != nil else { return }
        busy = true
        do {
            try await Task.sleep(nanoseconds:350_000_000)
            let data = try await p.api.search(key)
            try Task.checkCancellation()
            result = data; busy = false
            if smart, let first = data.tracks.first {
                let matches = await p.api.similar(to:first)
                try Task.checkCancellation()
                suggestions = matches
            }
        } catch { if !Task.isCancelled { busy = false; failed = true } }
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

}

// MARK: - Настройки

struct SettingsView: View {
    @EnvironmentObject var p: Player

    var body: some View {
        Form {
                Section { NavigationLink("Плеер и текст песен") { AppearanceView() } }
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
            .navigationTitle("Настройки")
            .miniPlayerInset()
    }
}
