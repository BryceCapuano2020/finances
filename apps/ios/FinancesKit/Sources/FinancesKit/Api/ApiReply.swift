import Foundation

public struct ApiReply: Sendable, Equatable {
    public let status: Int
    public let body: String

    public init(status: Int, body: String) {
        self.status = status
        self.body = body
    }

    public var ok: Bool { (200..<300).contains(status) }

    public var words: String? {
        let parsed = try? JSONSerialization.jsonObject(with: Data(body.utf8)) as? [String: Any]
        return parsed?["error"] as? String
    }

    public var message: String { words ?? "The server answered \(status)" }
}

struct ApiRefusal: Error, LocalizedError {
    let status: Int
    let words: String

    var errorDescription: String? { words }
}

extension ApiWriter {
    func accept(_ request: ApiRequest) async throws -> Data {
        guard let replying = self as? ApiReplying else { return try await send(request) }
        let reply = try await replying.reply(to: request)
        if reply.ok { return Data(reply.body.utf8) }
        if let words = reply.words { throw ApiRefusal(status: reply.status, words: words) }
        throw ApiError.status(reply.status)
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
