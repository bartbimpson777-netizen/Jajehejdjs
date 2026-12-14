import Foundation
import SwiftUI

extension Track {
    var independent: Bool { id.hasPrefix("gh:") || id.hasPrefix("jf:") }
}

struct EchoSong: Codable, Identifiable {
    var id: String
    var title: String
    var artist: String

    static func audioURL(_ id: String) -> URL? {
        guard id.range(of: "^gh:[A-Za-z0-9-]{1,39}:[0-9a-fA-F-]{36}\\.(mp3|m4a)$", options: .regularExpression) != nil else { return nil }
        let parts = id.split(separator: ":")
        return URL(string: "https://raw.githubusercontent.com/\(parts[1])/echo-music/HEAD/tracks/\(parts[2])")
    }
    var valid: Bool { Self.audioURL(id) != nil || id.range(of: "^[0-9]{1,20}$", options: .regularExpression) != nil }
    var track: Track {
        Track(id: id, title: title, artist: artist, album: "Echo", duration: 0, available: true)
    }
}

struct EchoProfile: Codable {
    var name = "Слушатель"
    var bio = ""
    var status = ""
    var color = "#B897FF"
    var avatar = ""
    var banner = ""
    var frame: String?
    var effect: String?
    var artist = false
    var favorite: EchoSong?
    var songs = [EchoSong]()

    func validated(owner: String) throws -> Self {
        guard songs.count <= 500, songs.allSatisfy({ $0.id.hasPrefix("gh:\(owner.lowercased()):") && EchoSong.audioURL($0.id) != nil }),
              favorite?.valid != false, color.range(of:"^#[0-9a-fA-F]{6}$",options:.regularExpression) != nil,
              name.count <= 60, bio.count <= 500, status.count <= 80 else { throw APIError(message:"Некорректный профиль") }
        return self
    }
}

// Keep the scoped GitHub credential in memory, separate from the public model.
struct EchoRepository {
    var owner: String
    private var key: String
    private static let session = URLSession(configuration: .ephemeral)
    init(owner: String, key: String = "") {
        self.owner = owner.lowercased()
        self.key = key
    }
    func api(_ path: String, body: [String:String]? = nil, optional: Bool = false) async throws -> [String:Any] {
        var req = URLRequest(url: URL(string:"https://api.github.com/" + path)!, cachePolicy:.reloadIgnoringLocalCacheData)
        if !key.isEmpty { req.setValue("Bearer " + key, forHTTPHeaderField:"Authorization") }
        if let body {
            req.httpMethod = "PUT"
            req.httpBody = try JSONEncoder().encode(body)
            req.setValue("application/json", forHTTPHeaderField:"Content-Type")
        }
        let (data, response) = try await Self.session.data(for:req)
        let code = (response as? HTTPURLResponse)?.statusCode ?? 0
        if optional && code == 404 { return [:] }
        guard (200...299).contains(code) else {
            throw APIError(message: code == 409 || code == 422 ? "Профиль изменён. Войдите снова перед публикацией." : "GitHub (\(code)) · Проверьте репозиторий echo-music и права доступа")
        }
        return Json.dict(try JSONSerialization.jsonObject(with:data))
    }
    static func login(key: String) async throws -> Self {
        guard !key.isEmpty, let user = try await Self(owner:"",key:key).api("user")["login"] as? String else { throw APIError(message:"Проверьте ключ GitHub") }
        return Self(owner:user,key:key)
    }
    func read() async throws -> (EchoProfile?, String?) {
        guard owner.range(of:"^[a-z0-9-]{1,39}$",options:.regularExpression) != nil else { throw APIError(message:"Введите логин GitHub") }
        let repo = try await api("repos/\(owner)/echo-music")
        guard repo["private"] as? Bool == false, (repo["full_name"] as? String)?.lowercased() == owner + "/echo-music" else {
            throw APIError(message:"Нужен открытый репозиторий echo-music")
        }
        let file = try await api("repos/\(owner)/echo-music/contents/profile.json",optional:true)
        if file.isEmpty { return (nil,nil) }
        guard let sha = file["sha"] as? String, let encoded = file["content"] as? String,
              let data = Data(base64Encoded:encoded,options:.ignoreUnknownCharacters), data.count <= 900000 else { throw APIError(message:"Не удалось прочитать профиль") }
        return (try JSONDecoder().decode(EchoProfile.self,from:data).validated(owner:owner),sha)
    }
    func put(_ path: String, data: Data, sha: String? = nil) async throws -> String {
        var payload = ["message":"Publish Echo " + path, "content":data.base64EncodedString()]
        payload["sha"] = sha
        let result = try await api("repos/\(owner)/echo-music/contents/" + path, body:payload)
        guard let revision = Json.dict(result["content"])["sha"] as? String else { throw APIError(message:"Проверьте результат на GitHub") }
        return revision
    }
}

@MainActor final class Community: ObservableObject {
    @Published var repo: EchoRepository?
    @Published var busy = false
    @Published var sharing = false
    @Published var socialError = ""
    @Published var notice = ""
    @Published var profile = EchoProfile() {
        didSet {
            if repo == nil { UserDefaults.standard.set(try? JSONEncoder().encode(profile),forKey:"echo.local") }
        }
    }
    private var revision: String?
    init() { restore() }
    private func restore() {
        let data = UserDefaults.standard.data(forKey:"echo.local") ?? Data()
        profile = (try? JSONDecoder().decode(EchoProfile.self, from:data)) ?? EchoProfile()
    }
    func logout() {
        if sharing, let repo { Task { try? await repo.updateActivity() } }
        sharing = false; socialError = ""
        repo = nil
        revision = nil
        restore()
        notice = ""
    }
    func login(_ key: String) async {
        busy = true
        defer { busy = false }
        do {
            let store = try await EchoRepository.login(key:key)
            let (remote,sha) = try await store.read()
            repo = store
            revision = sha
            if let remote { profile = remote }
            notice = remote == nil ? "Профиль ещё не опубликован" : "Профиль загружен"
        } catch { notice = error.localizedDescription }
    }
    func publish(audio: Data? = nil, ext: String = "", title: String = "") async {
        guard let repo, !busy else { return }
        busy = true
        defer { busy = false }
        do {
            if let audio {
                guard profile.artist, ["mp3","m4a"].contains(ext), audio.count <= 15000000 else { throw APIError(message:"Проверьте формат трека") }
                let file = UUID().uuidString + "." + ext
                _ = try await repo.put("tracks/" + file, data:audio)
                profile.songs.insert(EchoSong(id:"gh:\(repo.owner):" + file,title:title,artist:profile.name),at:0)
            }
            let data = try JSONEncoder().encode(profile.validated(owner:repo.owner))
            guard data.count <= 900000 else { throw APIError(message:"Выберите изображения меньшего размера") }
            revision = try await repo.put("profile.json",data:data,sha:revision)
            notice = "Опубликовано · @" + repo.owner
        } catch { notice = error.localizedDescription }
    }
}
