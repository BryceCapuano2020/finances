import Foundation

extension AppStore {
    public func fetch(_ path: String) async throws -> String? {
        guard !demo else { return nil }
        let data = try await writer.send(ApiRequest(method: .get, path: path, body: nil))
        return String(decoding: data, as: UTF8.self)
    }

    public func listTotal(_ path: String) async -> ListAnswer? {
        await writes?.value
        guard let text = try? await fetch(path),
              let total = try? JSONDecoder().decode(ListAnswer.Total?.self, from: Data(text.utf8))
        else { return nil }
        return ListAnswer(path: path, total: total)
    }

    public func perform(_ request: ApiRequest) async throws -> ApiReply? {
        guard !demo else { return nil }
        flush()
        await writes?.value
        if let replying = writer as? ApiReplying { return try await replying.reply(to: request) }
        let data = try await writer.send(request)
        return ApiReply(status: 200, body: String(decoding: data, as: UTF8.self))
    }

    public func reload() async {
        await load(demo: demo)
    }

    public var settled: Int? { sync == .syncing ? nil : revision }

    public var serverURL: URL? {
        storedCredentials()?.baseURL
    }

    public func webPage(_ route: String) -> URL? {
        guard !demo, let base = serverURL?.absoluteString else { return nil }
        let slash = base.hasSuffix("/") ? "" : "/"
        return URL(string: "\(base)\(slash)#/\(route)")
    }
}
