import Foundation

public struct ApiReply: Sendable, Equatable {
    public let status: Int
    public let body: String

    public init(status: Int, body: String) {
        self.status = status
        self.body = body
    }

    public var ok: Bool { (200..<300).contains(status) }

    public var message: String {
        let parsed = try? JSONSerialization.jsonObject(with: Data(body.utf8)) as? [String: Any]
        return parsed?["error"] as? String ?? "The server answered \(status)"
    }
}

public protocol ApiReplying: Sendable {
    func reply(to request: ApiRequest) async throws -> ApiReply
}

extension ApiClient: ApiReplying {
    public func reply(to request: ApiRequest) async throws -> ApiReply {
        guard let stored = try credentials.load() else { throw ApiError.missingCredentials }
        guard let url = URL(string: request.path, relativeTo: stored.baseURL.appending(path: ""))?.absoluteURL else {
            throw ApiError.status(400)
        }
        do {
            let (data, response) = try await transport.data(for: urlRequest(url, request, signedBy: stored))
            do {
                try ApiError.check(response)
            } catch ApiError.status(let code) {
                return ApiReply(status: code, body: String(decoding: data, as: UTF8.self))
            }
            let status = (response as? HTTPURLResponse)?.statusCode ?? 200
            return ApiReply(status: status, body: String(decoding: data, as: UTF8.self))
        } catch {
            throw ApiError.from(error)
        }
    }
}
