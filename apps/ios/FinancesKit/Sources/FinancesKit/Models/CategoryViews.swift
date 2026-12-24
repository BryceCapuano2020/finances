public struct CategoryListView: Codable, Sendable, Equatable {
    public struct Row: Codable, Sendable, Equatable, Identifiable {
        public var id: String
        public var name: String
        public var icon: String
        public var details: [String]
        public var count: String
        public var countLabel: String
        public var hidden: Bool
        public var canMerge: Bool
    }

    public struct Group: Codable, Sendable, Equatable {
        public var title: String
        public var rows: [Row]
    }

    public var groups: [Group]
}

public struct CategoryEditorView: Codable, Sendable, Equatable {
    public struct Draft: Codable, Sendable, Equatable {
        public var name: String
        public var group: String
        public var kind: String
        public var variability: String
        public var rollover: Bool
        public var hidden: Bool
    }

    public struct Choice: Codable, Sendable, Equatable {
        public var value: String
        public var label: String
    }

    public struct Target: Codable, Sendable, Equatable, Identifiable {
        public var id: String
        public var name: String
        public var group: String
        public var icon: String
    }

    public var found: Bool
    public var title: String
    public var draft: Draft
    public var maxName: Int
    public var taken: String?
    public var canSave: Bool
    public var groups: [String]
    public var kinds: [Choice]
    public var budgetTypes: [Choice]
    public var targets: [Target]
}

public struct CategoryEditorParams: Encodable, Sendable, Hashable {
    public let id: String?
    public let name: String?
    public let group: String?

    public init(id: String?, name: String? = nil, group: String? = nil) {
        self.id = id
        self.name = name
        self.group = group
    }
}
