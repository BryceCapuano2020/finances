import Foundation

public struct ApiRequest: Decodable, Sendable, Equatable {
    public enum Method: String, Decodable, Sendable {
        case get = "GET", patch = "PATCH", post = "POST", put = "PUT", delete = "DELETE"
    }

    public let method: Method
    public let path: String
    public let body: String?

    public init(method: Method, path: String, body: String?) {
        self.method = method
        self.path = path
        self.body = body
    }
}

public protocol ApiWriter: Sendable {
    func send(_ request: ApiRequest) async throws -> Data
}
