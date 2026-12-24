public struct ActivityParams: Encodable, Sendable, Hashable {
    public var demo: Bool
    public var connection: String?
    public var pages: [String]
    public var banks: String?
    public var connections: String?
    public var ops: [ActivityOp]
    public var skipped: [String: Int]

    public init(
        demo: Bool, connection: String? = nil, pages: [String] = [], banks: String? = nil,
        connections: String? = nil, ops: [ActivityOp] = [], skipped: [String: Int] = [:]
    ) {
        self.demo = demo
        self.connection = connection
        self.pages = pages
        self.banks = banks
        self.connections = connections
        self.ops = ops
        self.skipped = skipped
    }
}

private struct DemoResultParams: Encodable, Sendable {
    let demo = true
    let ops: [ActivityOp]
}

private struct ServedResultParams: Encodable, Sendable {
    let status: Int
    let body: String
    let message: String
    let done: String
    let kind: String
}

extension AppStore {
    public func activityDemo(_ ops: [ActivityOp]) async -> ActivityResultView? {
        await view("activityResult", DemoResultParams(ops: ops))
    }

    public func activityChange(_ action: ActivityAction) async throws -> ActivityResultView? {
        let request = ApiRequest(method: .post, path: action.path, body: action.body)
        guard let reply = try await perform(request) else { return nil }
        return await view(
            "activityResult",
            ServedResultParams(
                status: reply.status, body: reply.ok ? reply.body : "", message: reply.message,
                done: action.op.done, kind: action.op.kind
            )
        )
    }
}
