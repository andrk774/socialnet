import CryptoKit
import Foundation
import Security

struct Items<T: Decodable>: Decodable { let items: [T] }
struct Entry: Identifiable, Decodable {
    struct Author: Decodable { let first_name, last_name, username: String }
    let id: Int64
    let author: Author
    let text: String
}
struct Song: Identifiable, Decodable {
    let id, title, artist, url: String
    var media: URL? {
        guard let uuid = UUID(uuidString: id), uuid.uuidString.lowercased() == id,
              url == "/audio/\(id).mp3" else { return nil }
        return URL(string: SocialAPI.origin + url)
    }
}
struct TVLink: Decodable { let controller, challenge: String }
struct TVState: Decodable {
    let confirmed: Bool
    let revision, applied, count: Int
    let title, state: String
    var ready: Bool { confirmed && revision == applied }
}

enum SessionError: Error { case login, expired, unavailable }

struct Proof {
    let verifier: String
    let state: String
    private let created = ProcessInfo.processInfo.systemUptime
    static let scheme = "com.socialnet.mobile"

    private static func encode(_ data: Data) -> String {
        data.base64EncodedString().replacingOccurrences(of: "=", with: "")
            .replacingOccurrences(of: "+", with: "-").replacingOccurrences(of: "/", with: "_")
    }

    private static func random() throws -> String {
        var bytes = [UInt8](repeating: 0, count: 32)
        guard SecRandomCopyBytes(kSecRandomDefault, 32, &bytes) == errSecSuccess else {
            throw SessionError.login
        }
        return encode(Data(bytes))
    }

    init() throws {
        verifier = try Self.random()
        state = try Self.random()
    }

    func start() throws -> URL {
        var url = URLComponents(string: SocialAPI.origin + "/api/v1/auth/oidc/mango/start")
        let hash = SHA256.hash(data: Data(verifier.utf8))
        url?.queryItems = [
            URLQueryItem(name: "mobile_challenge", value: Self.encode(Data(hash))),
            URLQueryItem(name: "mobile_state", value: state)
        ]
        guard let result = url?.url else { throw SessionError.login }
        return result
    }

    func code(from callback: URL) throws -> String {
        guard ProcessInfo.processInfo.systemUptime - created < 600,
              let parts = URLComponents(url: callback, resolvingAgainstBaseURL: false),
              parts.scheme == Self.scheme, parts.host == "login", parts.path.isEmpty,
              parts.user == nil, parts.password == nil, parts.port == nil, parts.fragment == nil,
              let items = parts.queryItems, items.count == 2,
              items.first(where: { $0.name == "state" })?.value == state,
              let code = items.first(where: { $0.name == "code" })?.value, code.utf8.count == 43,
              code.range(of: "^[a-zA-Z0-9_-]{43}$", options: .regularExpression) != nil
        else { throw SessionError.login }
        return code
    }
}

private final class NoRedirect: NSObject, URLSessionTaskDelegate {
    func urlSession(_ session: URLSession, task: URLSessionTask,
                    willPerformHTTPRedirection response: HTTPURLResponse,
                    newRequest request: URLRequest, completionHandler: @escaping (URLRequest?) -> Void) {
        completionHandler(nil)
    }
}

// Each signed-in account has a private, memory-only cookie jar. Refresh is single-flight.
@MainActor final class SocialAPI {
    nonisolated static let origin = "https://social.mangoecosystem.ru"
    private struct Login: Decodable { let access_token: String }
    private let session: URLSession
    private var token = ""
    private var refresh: Task<String, Error>?
    private var closed = false

    init() {
        let configuration = URLSessionConfiguration.ephemeral
        configuration.urlCache = nil
        configuration.urlCredentialStorage = nil
        configuration.timeoutIntervalForRequest = 15
        configuration.timeoutIntervalForResource = 30
        session = URLSession(configuration: configuration, delegate: NoRedirect(), delegateQueue: nil)
    }

    private func request(_ path: String, _ payload: [String:Any]?, token: String) async throws -> Data {
        guard !closed, let url = URL(string: Self.origin + "/api/v1" + path) else { throw SessionError.expired }
        var r = URLRequest(url: url)
        if !token.isEmpty { r.setValue("Bearer " + token, forHTTPHeaderField: "Authorization") }
        if let payload = payload {
            r.httpMethod = "POST"
            r.setValue("application/json", forHTTPHeaderField: "Content-Type")
            r.httpBody = try JSONSerialization.data(withJSONObject: payload)
        }
        let (data, response) = try await session.data(for: r)
        guard !closed, let http = response as? HTTPURLResponse else { throw SessionError.unavailable }
        if http.statusCode == 401 { throw SessionError.expired }
        guard (200..<300).contains(http.statusCode) else { throw SessionError.unavailable }
        return data
    }

    func exchange(_ code: String, proof: Proof) async throws {
        let data = try await request("/auth/mobile/exchange", ["code":code, "verifier":proof.verifier], token:"")
        token = try JSONDecoder().decode(Login.self, from: data).access_token
        guard !token.isEmpty else { throw SessionError.login }
    }

    private func renew() async throws -> String {
        if let refresh = refresh { return try await refresh.value }
        let task = Task<String, Error> {
            let data = try await self.request("/auth/refresh", [:], token:"")
            let login = try JSONDecoder().decode(Login.self, from: data)
            guard !login.access_token.isEmpty else { throw SessionError.expired }
            return login.access_token
        }
        refresh = task
        defer { refresh = nil }
        token = try await task.value
        return token
    }

    func read<T: Decodable>(_ path: String, _ body: [String:Any]? = nil) async throws -> T {
        let used = token
        var data: Data
        do {
            data = try await request(path, body, token:used)
        } catch SessionError.expired {
            guard !closed else { throw SessionError.expired }
            if used == token { _ = try await renew() }
            data = try await request(path, body, token:token)
        }
        return try JSONDecoder().decode(T.self, from: data)
    }

    func close(controller: String?) async {
        guard !closed else { return }
        if let controller = controller {
            _ = try? await request("/tv/control", ["action":"close","controller":controller], token:token)
        }
        _ = try? await request("/auth/logout", [:], token:"")
        closed = true
        refresh?.cancel()
        token = ""
        session.invalidateAndCancel()
    }
}
