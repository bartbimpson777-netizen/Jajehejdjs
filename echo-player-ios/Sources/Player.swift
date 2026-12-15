import Foundation
import AVFoundation
import MediaPlayer
import Combine
import SwiftUI
import UIKit

enum ColorExtract {
    /// 24x24 пикселя обложки -> два акцентных цвета для фона
    static func colors(from image: UIImage) -> (Color, Color)? {
        guard let cg = image.cgImage else { return nil }
        let n = 24
        var pixels = [UInt8](repeating: 0, count: n * n * 4)
        var ok = false
        pixels.withUnsafeMutableBytes { buf in
            guard let ctx = CGContext(data: buf.baseAddress, width: n, height: n, bitsPerComponent: 8, bytesPerRow: n * 4,
                                      space: CGColorSpaceCreateDeviceRGB(),
                                      bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue) else { return }
            ctx.draw(cg, in: CGRect(x: 0, y: 0, width: n, height: n))
            ok = true
        }
        if !ok { return nil }
        var wr = 0.0, wg = 0.0, wb = 0.0, w = 0.0, ar = 0.0, ag = 0.0, ab = 0.0
        for i in stride(from: 0, to: pixels.count, by: 4) {
            let r = Double(pixels[i]), g = Double(pixels[i + 1]), b = Double(pixels[i + 2])
            let mx = max(r, g, b), mn = min(r, g, b)
            let s = mx > 0 ? (mx - mn) / mx : 0
            let wt = s * s * (mx / 255) + 0.03
            wr += r * wt; wg += g * wt; wb += b * wt; w += wt
            ar += r; ag += g; ab += b
        }
        let cnt = Double(n * n)
        func scale(_ r: Double, _ g: Double, _ b: Double, _ target: Double) -> Color {
            let k = target / max(r, g, b, 1)
            return Color(red: min(255, r * k) / 255, green: min(255, g * k) / 255, blue: min(255, b * k) / 255)
        }
        return (scale(wr / w, wg / w, wb / w, 150), scale(ar / cnt, ag / cnt, ab / cnt, 95))
    }
}

@MainActor
final class Player: ObservableObject {
    enum Mode { case normal, wave }
    enum Repeat { case off, all, one }

    // состояние плеера
    @Published var queue: [Track] = []
    @Published var index = -1
    @Published var isPlaying = false
    @Published var position: Double = 0
    @Published var duration: Double = 0
    @Published var mode: Mode = .normal
    @Published var shuffle = false
    @Published var repeatMode: Repeat = .off
    @Published var viaSC = false
    @Published var coverImage: UIImage?
    @Published var c1 = Color(white: 0.35)
    @Published var c2 = Color(white: 0.16)

    // аккаунт и данные
    @Published var user: UserInfo?
    @Published var liked = Set<String>()
    @Published var releases = [Track]()
    @Published var history: [Track] = []
    @Published var stations: [Station] = []

    // интерфейс
    @Published var tab = 1
    @Published var fullPlayer = false
    @Published var mixes: [Mix] = [] {
        didSet {
            if let data = try? JSONEncoder().encode(mixes) { UserDefaults.standard.set(data, forKey: "mixes") }
        }
    }
    @Published var sleepUntil: Date?
    private var sleepTask: Task<Void,Never>?

    func sleepAfter(_ minutes: Int) {
        sleepTask?.cancel()
        sleepUntil = nil
        guard minutes > 0 else { return }
        sleepUntil = Date().addingTimeInterval(Double(minutes * 60))
        sleepTask = Task { [weak self] in
            do { try await Task.sleep(nanoseconds: UInt64(minutes) * 60_000_000_000) } catch { return }
            self?.pause()
            self?.sleepUntil = nil
        }
    }
    @Published var showLogin = false
    @Published var toastText: String?

    // настройки
    @Published var scFallback = true { didSet { UserDefaults.standard.set(scFallback, forKey: "scFallback") } }
    @Published var quality = "high" { didSet { UserDefaults.standard.set(quality, forKey: "quality") } }
    @Published var scClientID = "" {
        didSet {
            UserDefaults.standard.set(scClientID, forKey: "scClientID")
            sc.setManual(scClientID)
        }
    }

    let api = YandexAPI.shared
    let sc = SoundCloudAPI.shared

    @Published var playbackSpeed:Float = 1 {
        didSet {
            player.defaultRate = playbackSpeed
            if isPlaying { player.rate = playbackSpeed }
        }
    }
    private let player = AVPlayer()
    private var bag = Set<AnyCancellable>()
    private var itemObs: AnyCancellable?
    private var endObs: AnyCancellable?
    private var timeObs: Any?
    private var token = 0
    private var started = false
    private var errors = 0
    private var back: [Int] = []
    private var waveStation = YandexAPI.waveID
    var playingStation: String { waveStation }
    private var waveBatch: String?
    private var waveBusy = false
    private var toastTask: Task<Void, Never>?

    var current: Track? { queue.indices.contains(index) ? queue[index] : nil }
    func canPlay(_ t: Track) -> Bool { t.available || scFallback }

    init() {
        let d = UserDefaults.standard
        if let data = d.data(forKey: "mixes") { mixes = (try? JSONDecoder().decode([Mix].self, from: data)) ?? [] }
        scFallback = d.object(forKey: "scFallback") as? Bool ?? true
        quality = d.string(forKey: "quality") ?? "high"
        scClientID = d.string(forKey: "scClientID") ?? ""
        if let data = d.data(forKey: "history"), let h = try? JSONDecoder().decode([Track].self, from: data) { history = h.filter { !$0.id.hasPrefix("jf:") } }
        try? AVAudioSession.sharedInstance().setCategory(.playback, mode: .default)
        try? AVAudioSession.sharedInstance().setActive(true)
        setupObservers()
        setupRemote()
    }

    // MARK: - Аккаунт

    func bootstrap() async {
        if let t = TokenStore.load() {
            api.token = t
            await refreshUser()
        }
    }

    func completeLogin(token t: String) async {
        showLogin = false
        api.token = t
        TokenStore.save(t)
        await refreshUser()
        if user != nil { toast("Вы вошли как \(user?.name ?? "")") }
    }

    func refreshUser() async {
        do {
            user = try await api.status()
            await loadLiked()
        } catch let e as APIError where e.status == 401 || e.status == 403 {
            logout()
            toast("Сессия истекла — войдите снова")
        } catch {
            toast("Яндекс: \(error.localizedDescription)")
        }
    }

    func logout() {
        api.token = nil; api.uid = nil
        TokenStore.clear()
        user = nil; liked = []; stations = []
    }

    func loadLiked() async {
        if let refs = try? await api.likedRefs() {
            liked = Set(refs.map { String($0.split(separator: ":").first ?? "") })
        }
    }

    func toggleLike(_ t: Track) async {
        guard !t.independent else { return }
        guard user != nil else { showLogin = true; return }
        let on = !liked.contains(t.id)
        if on { liked.insert(t.id) } else { liked.remove(t.id) }
        do { try await api.like(t.id, on) } catch {
            if on { liked.remove(t.id) } else { liked.insert(t.id) }
            toast("Не удалось изменить: \(error.localizedDescription)")
        }
    }

    func loadStations() async {
        guard user != nil, stations.isEmpty else { return }
        stations = (try? await api.stations()) ?? []
    }

    // MARK: - Очередь

    func setQueue(_ tracks: [Track], start: Int) {
        guard !tracks.isEmpty else { return }
        finalize(ended: false)
        mode = .normal
        queue = tracks
        back = []
        play(index: min(max(start, 0), tracks.count - 1))
    }

    func playAll(_ tracks: [Track], shuffled: Bool) {
        var list = tracks.filter { canPlay($0) }
        if shuffled { list.shuffle() }
        if list.isEmpty { toast("Нет треков для воспроизведения"); return }
        setQueue(list, start: 0)
    }

    func enqueueNext(_ t: Track) {
        if queue.isEmpty { setQueue([t], start: 0); return }
        queue.insert(t, at: index + 1)
        toast("Следующим в очереди: \(t.title)")
    }

    func removeFromQueue(at offsets: IndexSet) {
        for i in offsets.sorted(by: >) where i != index {
            queue.remove(at: i)
            if i < index { index -= 1 }
        }
    }

    func clearQueue() {
        if let c = current { queue = [c]; index = 0 } else { queue = []; index = -1 }
        back = []
    }

    // MARK: - Воспроизведение

    private func resolve(_ t: Track) async throws -> (URL, Bool) {
        if t.independent {
            guard let url = EchoSong.audioURL(t.id) else { throw APIError(message: "Недоступная запись") }
            return (url, false)
        }
        var ymErr: Error = APIError(message: "Трек недоступен в Яндекс Музыке")
        if t.available {
            do { return (try await api.streamURL(t.id, quality: quality), false) } catch { ymErr = error }
        }
        guard scFallback else { throw ymErr }
        do {
            let u = try await sc.findStream(title: t.title, artist: t.artist, duration: t.duration)
            return (u, true)
        } catch {
            throw APIError(message: "\(ymErr.localizedDescription); \(error.localizedDescription)")
        }
    }

    func play(index i: Int) {
        guard queue.indices.contains(i) else { return }
        finalize(ended: false)
        token += 1
        let tok = token
        if MPMediaLibrary.authorizationStatus() == .authorized { MPMusicPlayerController.applicationMusicPlayer.pause() }
        player.pause()
        player.replaceCurrentItem(with: nil)
        index = i; started = false; position = 0; viaSC = false
        let t = queue[i]
        duration = t.duration
        loadCover(t, tok)
        updateNowPlaying()
        Task {
            do {
                let (url, via) = try await resolve(t)
                guard tok == token else { return }
                viaSC = via
                if via { toast("Играю через SoundCloud") }
                let item = AVPlayerItem(url: url)
                observe(item, tok)
                player.replaceCurrentItem(with: item)
                player.play()
            } catch {
                guard tok == token else { return }
                toast("Не удалось воспроизвести: \(error.localizedDescription)")
                fail(tok)
            }
        }
    }

    private func fail(_ tok: Int) {
        errors += 1
        guard errors < 4 else { return }
        Task {
            try? await Task.sleep(nanoseconds: 800_000_000)
            if tok == token { next(auto: true) }
        }
    }

    private func observe(_ item: AVPlayerItem, _ tok: Int) {
        itemObs = item.publisher(for: \.status).receive(on: DispatchQueue.main).sink { [weak self] st in
            Task { @MainActor in
                guard let self = self, tok == self.token else { return }
                if st == .failed {
                    self.toast("Ошибка потока: \(item.error?.localizedDescription ?? "")")
                    self.fail(tok)
                } else if st == .readyToPlay {
                    let d = item.duration.seconds
                    if d.isFinite && d > 0 { self.duration = d }
                    self.updateNowPlaying()
                }
            }
        }
        endObs = NotificationCenter.default.publisher(for: .AVPlayerItemDidPlayToEndTime, object: item).sink { [weak self] _ in
            Task { @MainActor in
                guard let self = self, tok == self.token else { return }
                self.finalize(ended: true)
                self.next(auto: true)
            }
        }
    }

    private func setupObservers() {
        player.publisher(for: \.timeControlStatus).receive(on: DispatchQueue.main).sink { [weak self] s in
            Task { @MainActor in self?.statusChanged(s) }
        }.store(in: &bag)
        timeObs = player.addPeriodicTimeObserver(forInterval: CMTime(seconds: 0.1, preferredTimescale: 10), queue: .main) { [weak self] t in
            Task { @MainActor in
                guard let self = self else { return }
                let s = t.seconds
                if s.isFinite {
                    let changed = floor(s) != floor(self.position)
                    self.position = s
                    if changed { self.updateNowPlaying() }
                }
            }
        }
    }

    private func statusChanged(_ s: AVPlayer.TimeControlStatus) {
        isPlaying = s != .paused
        updateNowPlaying()
        guard s == .playing, !started, let t = current else { return }
        started = true
        errors = 0
        addHistory(t)
        if !t.independent && mode == .wave && !viaSC && user != nil {
            let st = waveStation, b = waveBatch
            Task { await api.waveFeedback(st, type: "trackStarted", trackId: t.id, seconds: 0, batch: b) }
        }
        Task { await ensureWave(force: false) }
    }

    // отчёт о прослушивании в Яндекс
    private func finalize(ended: Bool) {
        guard started, let t = current else { return }
        started = false
        guard !t.independent, user != nil, !viaSC else { return }
        let sec = position
        let isWave = mode == .wave, st = waveStation, b = waveBatch
        Task {
            if sec >= 5 { await api.playAudio(t, seconds: sec) }
            if isWave { await api.waveFeedback(st, type: ended ? "trackFinished" : "skip", trackId: t.id, seconds: sec, batch: b) }
        }
    }

    func next(auto: Bool = false) {
        guard !queue.isEmpty else { return }
        if auto && repeatMode == .one {
            player.seek(to: .zero)
            player.play()
            return
        }
        var i = 0
        if shuffle && mode != .wave && queue.count > 1 {
            repeat { i = Int.random(in: 0..<queue.count) } while i == index
        } else {
            i = index + 1
            if i >= queue.count {
                if mode == .wave {
                    Task {
                        await ensureWave(force: true)
                        if index + 1 < queue.count { back.append(index); play(index: index + 1) }
                    }
                    return
                } else if repeatMode == .all || !auto {
                    i = 0
                } else {
                    player.pause()
                    return
                }
            }
        }
        back.append(index)
        play(index: i)
    }

    func prev() {
        guard !queue.isEmpty else { return }
        if position > 3 { seek(to: 0); return }
        if let b = back.popLast() { play(index: b) }
        else if index > 0 { play(index: index - 1) }
        else if repeatMode == .all { play(index: queue.count - 1) }
        else { seek(to: 0) }
    }

    func resume() { if current != nil { player.play() } }
    func pause() { player.pause() }
    func togglePlay() {
        if current == nil { Task { await startWave() }; return }
        if player.timeControlStatus == .paused { player.play() } else { player.pause() }
    }

    func seek(to s: Double) {
        player.seek(to: CMTime(seconds: s, preferredTimescale: 600))
        position = s
        updateNowPlaying()
    }

    func toggleShuffle() {
        if mode == .wave { toast("В «Орбите» перемешивание не нужно"); return }
        shuffle.toggle()
    }

    func cycleRepeat() {
        switch repeatMode {
        case .off: repeatMode = .all
        case .all: repeatMode = .one
        case .one: repeatMode = .off
        }
    }

    // MARK: - Орбита

    func startWave(_ station: String = YandexAPI.waveID) async {
        guard user != nil else { showLogin = true; return }
        toast("Запускаю Орбиту…")
        do {
            let r = try await api.waveStart(station)
            guard !r.tracks.isEmpty else { toast("Орбита пока пуста"); return }
            finalize(ended: false)
            mode = .wave; waveStation = station; waveBatch = r.batch
            queue = r.tracks; back = []; shuffle = false
            tab = 1
            play(index: 0)
        } catch {
            toast(error.localizedDescription)
        }
    }

    private func ensureWave(force: Bool) async {
        guard mode == .wave else { return }
        if waveBusy {
            if force { while waveBusy { try? await Task.sleep(nanoseconds: 200_000_000) } }
            return
        }
        if !force && queue.count - index > 2 { return }
        waveBusy = true
        defer { waveBusy = false }
        guard let last = queue.last else { return }
        do {
            let r = try await api.waveTracks(waveStation, queue: last.id)
            waveBatch = r.batch
            let have = Set(queue.map { $0.id })
            queue.append(contentsOf: r.tracks.filter { !have.contains($0.id) })
            if index > 30 {          // не копим историю волны в памяти
                let drop = index - 10
                queue.removeFirst(drop)
                index -= drop
                back = back.map { $0 - drop }.filter { $0 >= 0 }
            }
        } catch { /* повторим при следующем треке */ }
    }

    // MARK: - История, обложка, системные элементы

    private func addHistory(_ t: Track) {
        history.removeAll { $0.id == t.id }
        history.insert(t, at: 0)
        if history.count > 150 { history = Array(history.prefix(150)) }
        if let d = try? JSONEncoder().encode(history) { UserDefaults.standard.set(d, forKey: "history") }
    }

    func clearHistory() {
        history = []
        UserDefaults.standard.removeObject(forKey: "history")
    }

    private func loadCover(_ t: Track, _ tok: Int) {
        coverImage = nil
        guard let s = t.cover, let url = URL(string: s) else { return }
        Task {
            guard let (data, _) = try? await URLSession.shared.data(from: url), let img = UIImage(data: data) else { return }
            guard tok == token else { return }
            coverImage = img
            if let cols = ColorExtract.colors(from: img) { c1 = cols.0; c2 = cols.1 }
            updateNowPlaying()
        }
    }

    private func updateNowPlaying() {
        guard let t = current else {
            MPNowPlayingInfoCenter.default().nowPlayingInfo = nil
            return
        }
        var info: [String: Any] = [
            MPMediaItemPropertyTitle: t.title,
            MPMediaItemPropertyArtist: t.artist,
            MPMediaItemPropertyAlbumTitle: t.album,
            MPMediaItemPropertyPlaybackDuration: duration,
            MPNowPlayingInfoPropertyElapsedPlaybackTime: position,
            MPNowPlayingInfoPropertyPlaybackRate: isPlaying ? 1.0 : 0.0,
        ]
        if let img = coverImage {
            info[MPMediaItemPropertyArtwork] = MPMediaItemArtwork(boundsSize: img.size) { _ in img }
        }
        MPNowPlayingInfoCenter.default().nowPlayingInfo = info
    }

    private func setupRemote() {
        let c = MPRemoteCommandCenter.shared()
        c.playCommand.addTarget { [weak self] _ in Task { @MainActor in self?.resume() }; return .success }
        c.pauseCommand.addTarget { [weak self] _ in Task { @MainActor in self?.pause() }; return .success }
        c.togglePlayPauseCommand.addTarget { [weak self] _ in Task { @MainActor in self?.togglePlay() }; return .success }
        c.nextTrackCommand.addTarget { [weak self] _ in Task { @MainActor in self?.next() }; return .success }
        c.previousTrackCommand.addTarget { [weak self] _ in Task { @MainActor in self?.prev() }; return .success }
        c.changePlaybackPositionCommand.addTarget { [weak self] e in
            if let e = e as? MPChangePlaybackPositionCommandEvent {
                let t = e.positionTime
                Task { @MainActor in self?.seek(to: t) }
            }
            return .success
        }
    }

    func toast(_ s: String) {
        toastText = s
        toastTask?.cancel()
        toastTask = Task {
            try? await Task.sleep(nanoseconds: 3_200_000_000)
            if !Task.isCancelled { toastText = nil }
        }
    }
}
