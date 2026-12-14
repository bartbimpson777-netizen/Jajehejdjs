import SwiftUI

extension Track {
    var jelly: Bool { id.hasPrefix("jf:") }
}

// Only metadata is stored in history. Session credentials live in memory.
struct Jellyfin {
    let server: URL
    let device = UUID().uuidString
    private(set) var token = ""
    private(set) var user = ""
    private(set) var name = ""

    init(_ address: String) throws {
        guard let url = URL(string: address), url.scheme == "https", url.host != nil,
              url.user == nil, url.password == nil, url.query == nil, url.fragment == nil else {
            throw APIError(message: "Укажите адрес сервера с https://")
        }
        server = url
    }

    private func endpoint(_ path: String, _ params: [String:String]) throws -> URL {
        var parts = URLComponents(url: server.appendingPathComponent(path), resolvingAgainstBaseURL: false)
        if !params.isEmpty { parts?.queryItems = params.map { URLQueryItem(name: $0.key, value: $0.value) } }
        guard let url = parts?.url else { throw APIError(message: "Некорректный адрес") }
        return url
    }

    private func request(_ path: String, params: [String:String] = [:], body: [String:String]? = nil) async throws -> [String:Any] {
        var r = URLRequest(url: try endpoint(path, params), cachePolicy: .reloadIgnoringLocalCacheData, timeoutInterval: 20)
        var auth = "MediaBrowser Client=\"Echo Player\", Device=\"iOS\", DeviceId=\"\(device)\", Version=\"0.2\""
        if !token.isEmpty { auth += ", Token=\"\(token)\"" }
        r.setValue(auth, forHTTPHeaderField: "Authorization")
        if let body {
            r.httpMethod = "POST"
            r.setValue("application/json", forHTTPHeaderField: "Content-Type")
            r.httpBody = try JSONEncoder().encode(body)
        }
        let (data, response) = try await URLSession.shared.data(for: r, delegate: NoRedirect())
        guard let http = response as? HTTPURLResponse, (200...299).contains(http.statusCode) else {
            throw APIError(message: "Jellyfin не принял запрос. Проверьте адрес и данные входа.")
        }
        return data.isEmpty ? [:] : Json.dict(try JSONSerialization.jsonObject(with: data))
    }

    mutating func login(_ login: String, password: String) async throws {
        let r = try await request("Users/AuthenticateByName", body: ["Username": login, "Pw": password])
        guard let t = Json.str(r["AccessToken"]), !t.isEmpty, let uid = Json.str(Json.dict(r["User"])["Id"]) else {
            throw APIError(message: "Не удалось войти в Jellyfin")
        }
        token = t
        user = uid
        name = login
    }

    func logout() async { _ = try? await request("Sessions/Logout", body: [:]) }

    func songs(_ query: String) async throws -> [Track] {
        var params = ["userId": user, "recursive":"true", "includeItemTypes":"Audio", "limit":"200", "sortBy":"SortName"]
        if !query.isEmpty { params["searchTerm"] = query }
        let result = try await request("Items", params: params)
        return Json.arr(result["Items"]).compactMap { item -> Track? in
            guard let id = Json.str(item["Id"]), let title = Json.str(item["Name"]) else { return nil }
            let art = Json.str(item["AlbumId"]) ?? id
            let cover = try? endpoint("Items/\(art)/Images/Primary", ["maxWidth":"600"])
            return Track(id: "jf:" + id, title: title, artist: (item["Artists"] as? [String] ?? []).joined(separator: ", "),
                         album: Json.str(item["Album"]) ?? "", cover: cover?.absoluteString,
                         duration: Json.num(item["RunTimeTicks"]) / 10000000, available: true)
        }
    }

    func stream(_ track: Track) throws -> URL {
        guard track.cover?.hasPrefix(server.appendingPathComponent("Items").absoluteString + "/") == true else {
            throw APIError(message: "Подключите исходный сервер Jellyfin")
        }
        return try endpoint("Audio/\(track.id.dropFirst(3))/stream.mp3",
                            ["api_key":token, "deviceId":device, "audioCodec":"mp3", "audioBitRate":"320000"])
    }
}

private final class NoRedirect: NSObject, URLSessionTaskDelegate {
    func urlSession(_ session: URLSession, task: URLSessionTask, willPerformHTTPRedirection response: HTTPURLResponse,
                    newRequest request: URLRequest, completionHandler: @escaping (URLRequest?) -> Void) {
        completionHandler(nil)
    }
}

struct ServerView: View {
    @EnvironmentObject var p: Player
    @AppStorage("jf.server") private var address = ""
    @State private var login = ""
    @State private var password = ""
    @State private var query = ""
    @State private var busy = false

    var body: some View {
        Form {
            if let server = p.server {
                Section(server.name) {
                    TextField("Исполнитель или трек", text: $query)
                    NavigationLink("Открыть треки") {
                        TrackListView(title: query.isEmpty ? "Jellyfin" : query) { .tracks(try await server.songs(query)) }
                    }
                    Text("До 200 треков за поиск").font(.caption).foregroundStyle(.secondary)
                    Button("Выйти", role: .destructive) {
                        if p.current?.jelly == true { p.pause() }
                        p.server = nil
                        Task { await server.logout() }
                    }
                }
            } else {
                Section("Личный сервер Jellyfin") {
                    TextField("https://music.example.com", text: $address).keyboardType(.URL)
                    TextField("Имя пользователя", text: $login)
                    SecureField("Пароль", text: $password)
                    Button(busy ? "Подключение…" : "Войти на сервер") {
                        busy = true
                        Task {
                            defer { password = ""; busy = false }
                            do {
                                var client = try Jellyfin(address)
                                try await client.login(login, password: password)
                                p.server = client
                            } catch { p.toast(error.localizedDescription) }
                        }
                    }.disabled(busy || login.isEmpty || password.isEmpty)
                }.textInputAutocapitalization(.never).autocorrectionDisabled()
                Text("Подключайтесь только к своему серверу. Вход действует до закрытия приложения.")
            }
        }.navigationTitle("Jellyfin").miniPlayerInset()
    }
}
