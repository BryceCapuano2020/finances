import Foundation

extension AppStore {
    private static let renamePage = 500

    public func renameMerchant(_ merchant: String, to name: String) async throws {
        try await edit("renameMerchant", RenameInput(merchant: merchant, to: name, pages: pages(of: merchant)))
    }

    public func alwaysCategorize(_ transaction: String) async throws {
        try await edit("alwaysCategorize", IdParams(transaction))
    }

    public func saveCategory(_ draft: CategoryDraft) async throws {
        try await edit("categorySave", CategoryDraftParams(draft))
    }

    public func mergeCategory(_ id: String, into: String, verb: String) async throws {
        try await edit("categoryMerge", MergeInput(id: id, intoId: into, verb: verb), holds: true)
    }

    public func planCategory(_ id: String, month: String, cents: Int) async throws {
        try await edit("categoryPlan", PlanInput(id: id, month: month, cents: cents))
    }

    public func history(_ kind: String, _ id: String) async throws -> String? {
        guard !demo else { return nil }
        let data = try await writer.send(ApiRequest(
            method: .get, path: "api/changes?limit=50&object=\(kind)&id=\(Self.query(id))", body: nil
        ))
        return String(decoding: data, as: UTF8.self)
    }

    public func undoChange(_ id: String) async throws -> Bool {
        let path = "api/changes/\(Self.query(id))/undo"
        let data = try await writer.send(ApiRequest(method: .post, path: path, body: nil))
        await load(demo: demo)
        let reply = try? JSONDecoder().decode(UndoReply.self, from: data)
        return reply?.skipped?.isEmpty != false
    }

    private func pages(of merchant: String) async throws -> [String] {
        guard !demo else { return [] }
        var pages: [String] = []
        while true {
            let path = "api/transactions?text=\(Self.query(merchant))&from=2000-01-01&to=\(today)"
                + "&limit=\(Self.renamePage)&offset=\(pages.count * Self.renamePage)"
            let data = try await writer.send(ApiRequest(method: .get, path: path, body: nil))
            let rows = try JSONDecoder().decode([PageRow].self, from: data)
            pages.append(String(decoding: data, as: UTF8.self))
            if rows.count < Self.renamePage { return pages }
        }
    }

    private static func query(_ value: String) -> String {
        var allowed = CharacterSet.alphanumerics
        allowed.insert(charactersIn: "-._~")
        return value.addingPercentEncoding(withAllowedCharacters: allowed) ?? value
    }
}

private struct UndoReply: Decodable {
    struct Row: Decodable {}
    let skipped: [Row]?
}

private struct PageRow: Decodable {
    let id: String
}

private struct RenameInput: Encodable, Sendable {
    let merchant: String
    let to: String
    let pages: [String]
}

private struct MergeInput: Encodable, Sendable {
    let id: String
    let intoId: String
    let verb: String
}

private struct PlanInput: Encodable, Sendable {
    let id: String
    let month: String
    let cents: Int
}
