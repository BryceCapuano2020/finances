import Foundation

public protocol SnapshotSource: Sendable {
    func snapshot(from: String, to: String) async throws -> String
}

public protocol KeyChecking: Sendable {
    func check(_ credentials: Credentials) async throws
}

public struct ApiClient: SnapshotSource, ApiWriter, KeyChecking {
    static let timeout: TimeInterval = 20
    static let syncTimeout: TimeInterval = 300

    let credentials: CredentialStore
    let transport: HTTPTransport

    public init(credentials: CredentialStore, transport: HTTPTransport = URLSessionTransport()) {
        self.credentials = credentials
        self.transport = transport
    }

    public func snapshot(from: String, to: String) async throws -> String {
        let path = "api/snapshot?from=\(from)&to=\(to)"
        let data = try await send(ApiRequest(method: .get, path: path, body: nil))
        return String(decoding: data, as: UTF8.self)
    }

    public func send(_ request: ApiRequest) async throws -> Data {
        guard let stored = try credentials.load() else { throw ApiError.missingCredentials }
        return try await send(request, signedBy: stored)
    }

    public func check(_ credentials: Credentials) async throws {
        _ = try await send(ApiRequest(method: .get, path: "api/sync-status", body: nil), signedBy: credentials)
    }

    private func send(_ request: ApiRequest, signedBy stored: Credentials) async throws -> Data {
        guard let url = URL(string: request.path, relativeTo: stored.baseURL.appending(path: ""))?.absoluteURL else {
            throw ApiError.status(400)
        }
        do {
            let (data, response) = try await transport.data(for: urlRequest(url, request, signedBy: stored))
            try ApiError.check(response)
            return data
        } catch {
            throw ApiError.from(error)
        }
    }

    func urlRequest(_ url: URL, _ request: ApiRequest, signedBy stored: Credentials) -> URLRequest {
        let wait = request.path == "api/plaid/sync" ? Self.syncTimeout : Self.timeout
        var urlRequest = URLRequest(url: url, timeoutInterval: wait)
        urlRequest.httpMethod = request.method.rawValue
        urlRequest.httpShouldHandleCookies = false
        urlRequest.httpBody = request.body.map { Data($0.utf8) }
        urlRequest.setValue(stored.clientId, forHTTPHeaderField: "CF-Access-Client-Id")
        urlRequest.setValue(stored.clientSecret, forHTTPHeaderField: "CF-Access-Client-Secret")
        urlRequest.setValue("application/json", forHTTPHeaderField: "Accept")
        if request.body != nil { urlRequest.setValue("application/json", forHTTPHeaderField: "Content-Type") }
        if request.method != .get { urlRequest.setValue(Self.origin(of: stored.baseURL), forHTTPHeaderField: "Origin") }
        return urlRequest
    }

    static func origin(of url: URL) -> String {
        let scheme = url.scheme?.lowercased() ?? ""
        let standard = scheme == "https" ? 443 : 80
        let port = url.port.flatMap { $0 == standard ? nil : ":\($0)" } ?? ""
        return "\(scheme)://\(url.host(percentEncoded: true)?.lowercased() ?? "")\(port)"
    }
}
