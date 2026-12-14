import Foundation
import Security

struct Track: Identifiable, Hashable, Codable {
    var id: String
    var albumId: String?
    var title: String
    var artist: String
    var album: String
    var cover: String?
    var duration: Double
    var available: Bool
    var genre: String?
    var year: Int?
}

struct Card: Identifiable, Hashable {
    enum Kind: String { case artist, album, playlist }
    var kind: Kind
    var key: String            // id артиста / альбома, либо "uid:kind" плейлиста
    var title: String
    var sub: String
    var cover: String?
    var id: String { kind.rawValue + "-" + key }
}

struct SearchResult {
    var tracks: [Track] = []
    var cards: [Card] = []
}

struct PlaylistInfo: Identifiable, Hashable {
    var uid: String
    var kind: String
    var title: String
    var count: Int
    var cover: String?
    var id: String { uid + ":" + kind }
}

struct Station: Identifiable, Hashable {
    var id: String
    var type: String
    var name: String
}

struct UserInfo {
    var uid: String
    var login: String
    var name: String
    var plus: Bool
}

struct APIError: LocalizedError {
    var message: String
    var status: Int = 0
    var errorDescription: String? { message }
}

enum Json {
    static func dict(_ a: Any?) -> [String: Any] { a as? [String: Any] ?? [:] }
    static func arr(_ a: Any?) -> [[String: Any]] { a as? [[String: Any]] ?? [] }
    static func str(_ a: Any?) -> String? {
        if let s = a as? String { return s }
        if let n = a as? NSNumber { return n.stringValue }
        return nil
    }
    static func num(_ a: Any?) -> Double { (a as? NSNumber)?.doubleValue ?? 0 }
}

func urlEncode(_ s: String) -> String {
    let allowed = CharacterSet.alphanumerics.union(CharacterSet(charactersIn: "-._~"))
    return s.addingPercentEncoding(withAllowedCharacters: allowed) ?? s
}

// Токен: Keychain, а при неудаче (бывает при установке через сайдлоад) — UserDefaults
enum TokenStore {
    private static let key = "yandex.token"

    static func save(_ token: String) {
        let base: [String: Any] = [kSecClass as String: kSecClassGenericPassword, kSecAttrAccount as String: key]
        SecItemDelete(base as CFDictionary)
        var add = base
        add[kSecValueData as String] = Data(token.utf8)
        if SecItemAdd(add as CFDictionary, nil) == errSecSuccess {
            UserDefaults.standard.removeObject(forKey: key)
        } else {
            UserDefaults.standard.set(token, forKey: key)
        }
    }

    static func load() -> String? {
        var q: [String: Any] = [kSecClass as String: kSecClassGenericPassword, kSecAttrAccount as String: key]
        q[kSecReturnData as String] = true
        q[kSecMatchLimit as String] = kSecMatchLimitOne
        var out: AnyObject?
        if SecItemCopyMatching(q as CFDictionary, &out) == errSecSuccess, let d = out as? Data,
           let s = String(data: d, encoding: .utf8) { return s }
        return UserDefaults.standard.string(forKey: key)
    }

    static func clear() {
        let base: [String: Any] = [kSecClass as String: kSecClassGenericPassword, kSecAttrAccount as String: key]
        SecItemDelete(base as CFDictionary)
        UserDefaults.standard.removeObject(forKey: key)
    }
}
