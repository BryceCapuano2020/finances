import Foundation

extension AppStore {
    public func setDisplay(_ key: String, _ on: Bool) async throws {
        try await edit("display", DisplayInput(key: key, on: on))
    }

    public func setAccent(_ value: String) async throws {
        try await edit("display", DisplayInput(key: "accent", value: value))
    }

    public func setAgentCap(_ id: String, _ cap: Int) async throws {
        guard !demo else { return }
        let body = String(decoding: try JSONEncoder().encode(["daily_row_cap": cap]), as: UTF8.self)
        _ = try await writer.send(ApiRequest(method: .patch, path: "api/connections/\(id)", body: body))
    }

    public func revokeAgent(_ id: String) async throws {
        guard !demo else { return }
        _ = try await writer.send(ApiRequest(method: .delete, path: "api/connections/\(id)", body: nil))
    }

    public func read(_ path: String, keeping last: String?) async -> String? {
        (try? await fetch(path)) ?? last
    }

    public func download(_ path: String) async throws -> Data {
        let session = URLSession(configuration: .ephemeral)
        defer { session.finishTasksAndInvalidate() }
        let client = ApiClient(credentials: credentials, transport: URLSessionTransport(session: session))
        return try await client.send(ApiRequest(method: .get, path: path, body: nil))
    }
}

private struct DisplayInput: Encodable, Sendable {
    let key: String
    var on: Bool?
    var value: String?
}
