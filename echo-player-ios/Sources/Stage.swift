import SwiftUI

struct WaveStage: View {
    @EnvironmentObject var p: Player
    @Environment(\.accessibilityReduceMotion) private var reduce
    @State private var moving = false
    private var live: Bool { p.mode == .wave && p.current != nil }
    @EnvironmentObject var look: Look
    private var sun: Color { Color(hex:look.accent) }

    var body: some View {
        VStack(spacing: 20) {
            Text("Моя волна").font(.system(size:54, weight:.heavy, design:look.rounded ? .rounded : .default)).tracking(-3)
                .lineLimit(1).minimumScaleFactor(0.5)
            HStack(spacing: 18) {
                if live { skip("backward.end.fill") { p.prev() } }
                Button {
                    if live { p.togglePlay() } else { Task { await p.startWave() } }
                } label: {
                    Image(systemName: live && p.isPlaying ? "pause.fill" : "play.fill")
                        .font(.system(size: 34)).foregroundColor(.black)
                        .frame(width: 96, height: 96).background(sun, in: Circle())
                }.accessibilityLabel(live && p.isPlaying ? "Пауза" : "Слушать волну")
                if live { skip("forward.end.fill") { p.next() } }
            }
            if let t = p.current {
                HStack {
                    CoverView(url:t.cover,size:36,radius:9)
                    Button { p.fullPlayer = true } label: {
                        Text(t.title + " — " + t.artist).font(.headline).lineLimit(1).frame(maxWidth: .infinity)
                    }
                    if !t.independent {
                        Button { Task { await p.toggleLike(t) } } label: {
                            Image(systemName: p.liked.contains(t.id) ? "heart.fill" : "heart").padding(.horizontal, 10)
                        }
                    }
                }.padding(16).background(alignment: .leading) {
                    GeometryReader { g in
                        Color.white.opacity(0.12).frame(width: g.size.width * min(1, p.position / max(p.duration, 1)))
                    }
                }.background(.white.opacity(0.09)).clipShape(Capsule())
            } else {
                Button(p.user == nil ? "Войти в Яндекс Музыку" : "Открыть библиотеку") {
                    if p.user == nil { p.showLogin = true } else { p.tab = 3 }
                }.font(.subheadline.bold()).padding().surface(28)
            }
        }
        .frame(maxWidth: .infinity).padding(.top, 64).padding(.bottom, 34)
        .background {
            ZStack {
                Ellipse().fill(Color(hex:look.first)).frame(width: 325, height: 146).rotationEffect(.degrees(moving ? 48 : -32))
                Ellipse().fill(Color(hex:look.second)).frame(width: 265, height: 170).rotationEffect(.degrees(moving ? -37 : 42))
                Ellipse().fill(sun).frame(width: 192, height: 124).rotationEffect(.degrees(moving ? 15 : -59)).offset(y: -30)
            }
            .blur(radius: 33).opacity(0.91)
            .scaleEffect(moving ? 1.1 : 0.91)
            .onAppear {
                if !reduce && look.motion { withAnimation(.easeInOut(duration:look.speed/2).repeatForever(autoreverses: true)) { moving = true } }
            }
        }
    }

    private func skip(_ icon: String, action: @escaping () -> Void) -> some View {
        Button(action: action) {
            Image(systemName: icon).font(.title3).frame(width: 54, height: 54)
        }.disabled(!live)
    }
}

struct LyricLine {
    let time: Double
    let words: String

    static func parse(_ text: String) -> [Self] {
        text.split(whereSeparator: { $0.isNewline }).flatMap { row -> [Self] in
            let pieces = row.components(separatedBy: "]")
            let words = (pieces.last ?? "").trimmingCharacters(in: .whitespaces)
            return pieces.dropLast().compactMap {
                let parts = $0.dropFirst().split(separator: ":")
                guard $0.first == "[", parts.count == 2, let m = Int(parts[0]), let s = Double(parts[1]), s.isFinite else { return nil }
                return Self(time: Double(m)*60+s, words: words.isEmpty ? "♪" : words)
            }
        }.sorted { $0.time < $1.time }
    }
}

struct Lyrics: View {
    @EnvironmentObject var p: Player
    @Environment(\.accessibilityReduceMotion) private var reduce
    @EnvironmentObject var look: Look
    @State private var lines = [LyricLine]()
    @State private var message = ""
    private var active: Int { lines.lastIndex { $0.time <= p.position } ?? -1 }

    var body: some View {
        ScrollViewReader { proxy in
            ScrollView(showsIndicators: false) {
                if lines.isEmpty { Text(message).padding().foregroundStyle(.secondary) }
                VStack(alignment: .leading, spacing: 18) {
                    ForEach(lines.indices, id: \.self) { i in
                        Button { p.seek(to: lines[i].time) } label: {
                            Text(lines[i].words).font(.title2.bold()).multilineTextAlignment(.leading)
                                .foregroundColor(.white.opacity(active == i ? 1 : 0.38))
                                .scaleEffect(active == i ? 1 : 0.94, anchor: .leading)
                                .frame(maxWidth: .infinity, alignment: .leading)
                        }.id(i)
                    }
                }.padding(.vertical, 70)
            }
            .onChange(of: active) { i in
                withAnimation(reduce || !look.motion ? nil : .easeInOut(duration: 0.38)) { proxy.scrollTo(i, anchor: .center) }
            }
        }
        .mask(LinearGradient(colors: [.clear,.black,.black,.black,.clear], startPoint: .top, endPoint: .bottom))
        .task(id: p.current?.id) {
            lines = []
            message = "Ищу текст в LRCLIB…"
            guard let t = p.current else { message = "Выберите трек"; return }
            var url = URLComponents(string: "https://lrclib.net/api/get")!
            url.queryItems = [URLQueryItem(name:"artist_name", value:t.artist), URLQueryItem(name:"track_name", value:t.title),
                              URLQueryItem(name:"album_name", value:t.album), URLQueryItem(name:"duration", value:String(Int(t.duration.rounded())))]
            do {
                let (data, _) = try await URLSession.shared.data(from: url.url!)
                let json = Json.dict(try JSONSerialization.jsonObject(with: data))
                try Task.checkCancellation()
                lines = LyricLine.parse(Json.str(json["syncedLyrics"]) ?? "")
                message = Json.str(json["plainLyrics"]) ?? "Для этого трека нет текста"
            } catch { if !Task.isCancelled { message = "Не удалось загрузить текст" } }
        }
    }
}
