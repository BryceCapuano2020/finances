import Foundation

public protocol SnapshotSource: Sendable {
    func snapshot(from: String, to: String) async throws -> Snapshot
}

public struct ApiClient: SnapshotSource {
    let credentials: CredentialStore
    let transport: HTTPTransport

    public init(credentials: CredentialStore, transport: HTTPTransport = URLSessionTransport()) {
        self.credentials = credentials
        self.transport = transport
    }

    public func snapshot(from: String, to: String) async throws -> Snapshot {
        guard let stored = try credentials.load() else { throw ApiError.missingCredentials }
        let url = stored.baseURL.appending(path: "api/snapshot")
            .appending(queryItems: [URLQueryItem(name: "from", value: from), URLQueryItem(name: "to", value: to)])
        let (data, response) = try await transport.data(for: request(url, signedBy: stored))
        try ApiError.check(response)
        return try JSONDecoder().decode(Snapshot.self, from: data)
    }

    private func request(_ url: URL, signedBy stored: Credentials) -> URLRequest {
        var request = URLRequest(url: url)
        request.setValue(stored.clientId, forHTTPHeaderField: "CF-Access-Client-Id")
        request.setValue(stored.clientSecret, forHTTPHeaderField: "CF-Access-Client-Secret")
        request.setValue("application/json", forHTTPHeaderField: "Accept")
        return request
    }
}
