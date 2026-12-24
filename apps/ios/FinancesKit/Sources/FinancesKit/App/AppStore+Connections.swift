import Foundation

public enum LinkResult: Sendable, Equatable {
    case linking, saved, reload
    case refused(String)
}

extension AppStore {
    public func removeBank(_ id: String, name: String) async throws {
        try await edit("removeBank", RemoveBankInput(id: id, name: name), holds: true)
    }

    public func resumeBank(_ id: String) async throws {
        try await edit("resumeBank", ResumeBankInput(id: id, at: Date().ISO8601Format()), offersUndo: false)
    }

    public func mergeDuplicates(_ refs: String) async throws {
        let decoded = try JSONDecoder().decode([DuplicateRefInput].self, from: Data(refs.utf8))
        try await edit("mergeDuplicates", MergeInput(refs: decoded))
    }

    public func syncBanks(pause: Duration = .seconds(5)) async -> String? {
        let request = ApiRequest(method: .post, path: "api/plaid/sync", body: "{}")
        var refusal: String?
        do {
            guard let reply = try await perform(request) else { return nil }
            if !reply.ok {
                refusal = reply.message
            } else if (try? JSONDecoder().decode(SyncState.self, from: Data(reply.body.utf8)))?.status == "running" {
                try await untilSyncEnds(pause)
            }
        } catch {
            refusal = error is ApiError ? "Refresh failed" : error.localizedDescription
        }
        if Task.isCancelled { return nil }
        await reload()
        return refusal
    }

    private func untilSyncEnds(_ pause: Duration) async throws {
        var misses = 0
        var running = true
        while running {
            try await Task.sleep(for: pause)
            do {
                let body = try await fetch("api/plaid/items") ?? ""
                running = try JSONDecoder().decode(SyncState.self, from: Data(body.utf8)).syncing == true
                misses = 0
            } catch {
                misses += 1
                if misses == 3 { throw error }
            }
        }
        try await Task.sleep(for: pause)
    }

    public func confirmLink(_ id: String, body: String) async throws -> LinkResult {
        try await settleLink(id, "confirm", body: body)
    }

    public func finishLink(_ id: String) async throws -> LinkResult {
        try await settleLink(id, "confirm", body: #"{"matches":{}}"#)
    }

    public func discardLink(_ id: String) async throws -> LinkResult {
        try await settleLink(id, "discard", body: "{}")
    }

    public func linkPath(_ id: String, _ step: String) -> String {
        let safe = CharacterSet.alphanumerics.union(CharacterSet(charactersIn: "-_.~"))
        let encoded = id.addingPercentEncoding(withAllowedCharacters: safe) ?? id
        return "api/plaid/items/\(encoded)/\(step)"
    }

    private func settleLink(_ id: String, _ step: String, body: String) async throws -> LinkResult {
        let request = ApiRequest(method: .post, path: linkPath(id, step), body: body)
        let sent: ApiReply?
        do {
            sent = try await perform(request)
        } catch ApiError.offline where step == "confirm" {
            return .linking
        }
        guard let reply = sent else {
            let input = SettleBankInput(id: id, saved: step == "confirm", at: Date().ISO8601Format())
            try await edit("settleBank", input, offersUndo: false)
            return .saved
        }
        if reply.status == 408 { return .linking }
        guard reply.ok else { return .refused(reply.message) }
        let state = try? JSONDecoder().decode(LinkState.self, from: Data(reply.body.utf8))
        if state?.status == "linking" { return .linking }
        await reload()
        return state?.error == nil ? .saved : .reload
    }
}

private struct SyncState: Decodable {
    let status: String?
    let syncing: Bool?
}

private struct RemoveBankInput: Encodable, Sendable {
    let id: String
    let name: String
}

private struct ResumeBankInput: Encodable, Sendable {
    let id: String
    let at: String
}

private struct SettleBankInput: Encodable, Sendable {
    let id: String
    let saved: Bool
    let at: String
}

private struct DuplicateRefInput: Codable, Sendable {
    let keepId: String
    let removeId: String
}

private struct MergeInput: Encodable, Sendable {
    let refs: [DuplicateRefInput]
}
