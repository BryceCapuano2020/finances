import Foundation

extension AppStore {
    public func saveRule(_ id: String?, _ draft: RuleDraft) async throws -> String? {
        guard let made = try await edit("ruleSave", RuleSaveInput(id: id, draft: draft), offersUndo: false) else {
            return nil
        }
        return id ?? made.replies.first.flatMap(RuleReply.parsed) ?? made.id
    }

    public func applyRule(_ id: String, previous: String?) async throws {
        try await edit("ruleApply", RuleApplyInput(id: id, previous: previous))
    }

    public func deleteRule(_ id: String) async throws {
        try await edit("ruleDelete", IdParams(id))
    }

    public func cleanUpRules() async throws {
        try await edit("ruleCleanUp", NoParams())
    }

    public func moveRule(_ id: String, to index: Int) async throws {
        try await edit("ruleMove", RuleMoveInput(id: id, to: index))
    }
}

extension ApiRequest {
    func filled(from replies: [String]) -> ApiRequest {
        guard let body, body.contains("{reply:") else { return self }
        let filled = replies.enumerated().reduce(body) { text, reply in
            guard let id = RuleReply.parsed(reply.element) else { return text }
            return text.replacingOccurrences(of: "{reply:\(reply.offset)}", with: id)
        }
        return ApiRequest(method: method, path: path, body: filled)
    }
}

private struct RuleReply: Decodable {
    let id: String?

    static func parsed(_ text: String) -> String? {
        (try? JSONDecoder().decode(RuleReply.self, from: Data(text.utf8)))?.id
    }
}

private struct RuleSaveInput: Encodable, Sendable {
    let id: String?
    let draft: RuleDraft
}

private struct RuleApplyInput: Encodable, Sendable {
    let id: String
    let previous: String?
}

private struct RuleMoveInput: Encodable, Sendable {
    let id: String
    let to: Int
}
