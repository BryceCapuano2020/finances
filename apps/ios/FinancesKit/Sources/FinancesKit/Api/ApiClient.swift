import Foundation

public protocol SnapshotSource: Sendable {
    func snapshot(from: String, to: String) async throws -> Snapshot
}

public struct ApiClient: SnapshotSource, ApiWriter {
    static let timeout: TimeInterval = 20

    let credentials: CredentialStore
    let transport: HTTPTransport

    public init(credentials: CredentialStore, transport: HTTPTransport = URLSessionTransport()) {
        self.credentials = credentials
        self.transport = transport
    }

    public func snapshot(from: String, to: String) async throws -> Snapshot {
        let path = "api/snapshot?from=\(from)&to=\(to)"
        let data = try await send(ApiRequest(method: .get, path: path, body: nil))
        return try JSONDecoder().decode(Snapshot.self, from: data)
    }

    public func send(_ request: ApiRequest) async throws -> Data {
        guard let stored = try credentials.load() else { throw ApiError.missingCredentials }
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

    private func urlRequest(_ url: URL, _ request: ApiRequest, signedBy stored: Credentials) -> URLRequest {
        var urlRequest = URLRequest(url: url, timeoutInterval: Self.timeout)
        urlRequest.httpMethod = request.method.rawValue
        urlRequest.httpBody = request.body
        urlRequest.setValue(stored.clientId, forHTTPHeaderField: "CF-Access-Client-Id")
        urlRequest.setValue(stored.clientSecret, forHTTPHeaderField: "CF-Access-Client-Secret")
        urlRequest.setValue("application/json", forHTTPHeaderField: "Accept")
        if request.body != nil { urlRequest.setValue("application/json", forHTTPHeaderField: "Content-Type") }
        return urlRequest
    }
}
