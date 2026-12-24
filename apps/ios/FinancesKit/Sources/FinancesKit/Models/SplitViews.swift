public struct SplitDraftLine: Codable, Sendable, Hashable {
    public var categoryId: String?
    public var name: String?
    public var text: String
    public var problem: String?

    public init(categoryId: String?, name: String? = nil, text: String) {
        self.categoryId = categoryId
        self.name = name
        self.text = text
    }
}

public struct SplitLineSave: Codable, Sendable, Hashable {
    public var categoryId: String?
    public var amountCents: Int
}

public struct SplitDraftView: Codable, Sendable, Equatable {
    public var lines: [SplitDraftLine]
    public var rest: String
    public var caution: Bool
    public var canAdd: Bool
    public var save: [SplitLineSave]?
}

public struct SplitDraftParams: Encodable, Sendable, Hashable {
    public var id: String
    public var draft: [SplitDraftLine]?

    public init(id: String, draft: [SplitDraftLine]? = nil) {
        self.id = id
        self.draft = draft
    }
}
