import Foundation

public struct ApiRequest: Sendable, Equatable {
    public enum Method: String, Sendable {
        case get = "GET", patch = "PATCH", post = "POST", put = "PUT", delete = "DELETE"
    }

    public let method: Method
    public let path: String
    public let body: Data?

    public static func patch(_ path: String, _ body: some Encodable) -> ApiRequest {
        ApiRequest(method: .patch, path: path, body: encoded(body))
    }

    public static func post(_ path: String, _ body: some Encodable) -> ApiRequest {
        ApiRequest(method: .post, path: path, body: encoded(body))
    }

    public static func put(_ path: String, _ body: some Encodable) -> ApiRequest {
        ApiRequest(method: .put, path: path, body: encoded(body))
    }

    public static func delete(_ path: String) -> ApiRequest {
        ApiRequest(method: .delete, path: path, body: nil)
    }

    private static func encoded(_ body: some Encodable) -> Data? {
        let encoder = JSONEncoder()
        encoder.outputFormatting = .sortedKeys
        return try? encoder.encode(body)
    }
}

public protocol ApiWriter: Sendable {
    func send(_ request: ApiRequest) async throws -> Data
}
