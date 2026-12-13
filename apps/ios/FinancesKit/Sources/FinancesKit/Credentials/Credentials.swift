import Foundation

public struct Credentials: Codable, Sendable, Equatable {
    public var baseURL: URL
    public var clientId: String
    public var clientSecret: String

    public init(baseURL: URL, clientId: String, clientSecret: String) {
        self.baseURL = baseURL
        self.clientId = clientId
        self.clientSecret = clientSecret
    }
}

public protocol CredentialStore: Sendable {
    func load() throws -> Credentials?
    func save(_ credentials: Credentials) throws
    func clear() throws
}
