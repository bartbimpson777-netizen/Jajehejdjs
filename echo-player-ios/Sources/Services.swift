import SwiftUI
import CryptoKit
import AuthenticationServices
import MediaPlayer

private extension Data {
    var base64URL: String {
        base64EncodedString().replacingOccurrences(of:"+",with:"-").replacingOccurrences(of:"/",with:"_").replacingOccurrences(of:"=",with:"")
    }
}

@MainActor final class Spotify: NSObject, ObservableObject, ASWebAuthenticationPresentationContextProviding {
    @AppStorage("spotifyClient") var client = ""
    @Published var name = ""
    @Published var songs: [EchoSong] = []
    @Published var status = ""
    private var token = ""
    private var session: ASWebAuthenticationSession?
    private let callback = "echoplayer://spotify/callback"
    func presentationAnchor(for session: ASWebAuthenticationSession) -> ASPresentationAnchor {
        UIApplication.shared.connectedScenes.compactMap { ($0 as? UIWindowScene)?.keyWindow }.first ?? UIWindow()
    }
    func logout() {
        session?.cancel(); session = nil
        token = ""; name = ""; status = ""; songs = []
    }
    func login() {
        logout()
        let state = UUID().uuidString
        let verifier = UUID().uuidString + UUID().uuidString
        let clientID = client
        var url = URLComponents(string:"https://accounts.spotify.com/authorize")!
        let params = ["response_type":"code","client_id":clientID,"redirect_uri":callback,"state":state,
                      "scope":"user-library-read user-modify-playback-state","code_challenge_method":"S256",
                      "code_challenge":Data(SHA256.hash(data:Data(verifier.utf8))).base64URL]
        url.queryItems = params.map { URLQueryItem(name:$0.key,value:$0.value) }
        session = ASWebAuthenticationSession(url:url.url!,callbackURLScheme:"echoplayer") { [weak self] url,_ in
            Task { @MainActor in
                guard let self, let url, url.host == "spotify", url.path == "/callback",
                      let items = URLComponents(url:url,resolvingAgainstBaseURL:false)?.queryItems,
                      items.first(where: { $0.name == "state" })?.value == state,
                      let code = items.first(where: { $0.name == "code" })?.value else { return }
                await self.connect(code,verifier,clientID)
            }
        }
        session?.presentationContextProvider = self
        session?.start()
    }
    private func connect(_ code:String,_ verifier:String,_ id:String) async {
        do {
            var request = URLRequest(url:URL(string:"https://accounts.spotify.com/api/token")!)
            request.httpMethod = "POST"
            request.setValue("application/x-www-form-urlencoded",forHTTPHeaderField:"Content-Type")
            request.httpBody = Data("grant_type=authorization_code&client_id=\(urlEncode(id))&redirect_uri=\(urlEncode(callback))&code=\(urlEncode(code))&code_verifier=\(urlEncode(verifier))".utf8)
            let (data,_) = try await URLSession.shared.data(for:request)
            guard let key = Json.dict(try JSONSerialization.jsonObject(with:data))["access_token"] as? String else { throw APIError(message:"Проверьте Client ID и Redirect URI") }
            token = key
            let user = try await api("me")
            name = user["display_name"] as? String ?? "Spotify"
            let result = try await api("me/tracks?limit=50")
            songs = Json.arr(result["items"]).compactMap { row in
                let track = Json.dict(row["track"])
                guard let uri = track["uri"] as? String, let title = track["name"] as? String else { return nil }
                return EchoSong(id:uri,title:title,artist:Json.arr(track["artists"]).first?["name"] as? String ?? "")
            }
            status = songs.isEmpty ? "Избранное пусто" : ""
        } catch { status = error.localizedDescription }
    }
    private func api(_ path:String,body:[String:Any]? = nil) async throws -> [String:Any] {
        var req = URLRequest(url:URL(string:"https://api.spotify.com/v1/" + path)!)
        req.setValue("Bearer " + token,forHTTPHeaderField:"Authorization")
        if let body {
            req.httpMethod = "PUT"
            req.setValue("application/json",forHTTPHeaderField:"Content-Type")
            req.httpBody = try JSONSerialization.data(withJSONObject:body)
        }
        let (data,r) = try await URLSession.shared.data(for:req)
        let code = (r as? HTTPURLResponse)?.statusCode ?? 0
        guard (200...299).contains(code) else {
            if code == 401 { logout() }
            throw APIError(message:code == 404 ? "Включите Spotify на устройстве" : "Spotify (\(code)) · проверьте подписку и вход")
        }
        return data.isEmpty ? [:] : Json.dict(try JSONSerialization.jsonObject(with:data))
    }
    func play(_ song: EchoSong) async {
        do { _ = try await api("me/player/play",body:["uris":[song.id]]); status = "Spotify Connect · " + song.title }
        catch { status = error.localizedDescription }
    }
}

struct ServicesView: View {
    @EnvironmentObject var p: Player
    @EnvironmentObject var spotify: Spotify
    @State private var library = [MPMediaItem]()
    @State private var info = ""
    var body: some View {
        Form {
            Section("Яндекс Музыка") {
                if let user = p.user {
                    Text(user.name)
                    Button("Выйти",role:.destructive) { p.logout() }
                } else { Button("Войти через Яндекс") { p.showLogin = true } }
            }
            Section("Apple Music") {
                Button("Разрешить доступ к медиатеке") {
                    MPMediaLibrary.requestAuthorization { status in
                        DispatchQueue.main.async {
                            guard status == .authorized else { info = "Нет доступа к медиатеке"; return }
                            library = MPMediaQuery.songs().items ?? []
                            info = library.isEmpty ? "Нет песен в медиатеке" : ""
                        }
                    }
                }
                if !info.isEmpty { Text(info) }
                if !library.isEmpty {
                    DisclosureGroup("Медиатека · \(library.count)") {
                        Button("Пауза Apple Music") { MPMusicPlayerController.applicationMusicPlayer.pause() }
                        ForEach(library,id:\.persistentID) { song in
                            Button((song.title ?? "") + " · " + (song.artist ?? "")) {
                                p.pause()
                                let player = MPMusicPlayerController.applicationMusicPlayer
                                player.setQueue(with:MPMediaItemCollection(items:[song]))
                                player.play()
                            }
                        }
                    }
                }
            }
            Section("Spotify Connect") {
                if spotify.name.isEmpty {
                    TextField("Spotify Client ID",text:$spotify.client).textInputAutocapitalization(.never).autocorrectionDisabled()
                    Text("Redirect URI для приложения Spotify Developer").font(.caption)
                    Text("echoplayer://spotify/callback").textSelection(.enabled)
                    Button("Войти в Spotify") { spotify.login() }.disabled(spotify.client.isEmpty)
                } else {
                    Button("Выйти · " + spotify.name) { spotify.logout() }
                    Text("Последние 50 избранных. Для воспроизведения нужны Premium и активное устройство Spotify Connect.").font(.footnote)
                    ForEach(spotify.songs) { song in
                        Button(song.title + " · " + song.artist) { p.pause(); Task { await spotify.play(song) } }
                    }
                }
                if !spotify.status.isEmpty { Text(spotify.status) }
            }
            Section("Вход и прослушивание в сервисе") {
                Link("SoundCloud",destination:URL(string:"https://soundcloud.com/you/likes")!)
                Link("YouTube Music",destination:URL(string:"https://music.youtube.com/library")!)
                Link("Spotify",destination:URL(string:"https://open.spotify.com/")!)
            }
        }.navigationTitle("Сервисы")
    }
}
