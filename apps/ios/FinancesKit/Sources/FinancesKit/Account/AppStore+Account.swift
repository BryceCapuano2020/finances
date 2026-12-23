extension AppStore {
    public func renameAccount(_ id: String, _ name: String) async throws {
        try await edit("renameAccount", RenameInput(id: id, name: name))
    }

    public func hideAccount(_ id: String, _ hidden: Bool) async throws {
        try await edit("hideAccount", HideInput(id: id, hidden: hidden))
    }

    public func closeAccount(_ id: String) async throws {
        try await edit("closeAccount", IdParams(id))
    }

    public func keepByStatement(_ id: String) async throws {
        try await edit("keepByStatement", IdParams(id))
    }

    public func includeBeforeConnected(_ on: Bool) async throws {
        try await edit("backfill", BackfillInput(on: on))
    }

    public func undoChange(_ id: String) async throws {
        try await edit("undoChange", IdParams(id))
    }
}

private struct RenameInput: Encodable, Sendable {
    let id: String
    let name: String
}

private struct HideInput: Encodable, Sendable {
    let id: String
    let hidden: Bool
}

private struct BackfillInput: Encodable, Sendable {
    let on: Bool
}
