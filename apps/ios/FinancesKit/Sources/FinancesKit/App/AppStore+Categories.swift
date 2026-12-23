extension AppStore {
    public func saveCategory(_ id: String?, _ draft: CategoryEditorView.Draft) async throws {
        try await edit("saveCategory", SaveCategoryInput(id: id, draft: draft))
    }

    public func hideCategory(_ id: String, _ hidden: Bool) async throws {
        try await edit("hideCategory", HideCategoryInput(id: id, hidden: hidden))
    }

    public func mergeCategory(_ id: String, into intoId: String) async throws {
        try await edit("mergeCategory", MergeCategoryInput(id: id, intoId: intoId), holds: true)
    }
}

private struct SaveCategoryInput: Encodable, Sendable {
    let id: String?
    let draft: CategoryEditorView.Draft

    private enum Keys: String, CodingKey { case id }

    func encode(to encoder: Encoder) throws {
        try draft.encode(to: encoder)
        var values = encoder.container(keyedBy: Keys.self)
        try values.encodeIfPresent(id, forKey: .id)
    }
}

private struct HideCategoryInput: Encodable, Sendable {
    let id: String
    let hidden: Bool
}

private struct MergeCategoryInput: Encodable, Sendable {
    let id: String
    let intoId: String
}
