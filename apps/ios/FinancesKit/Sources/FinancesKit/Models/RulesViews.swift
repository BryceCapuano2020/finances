public struct RuleDraft: Codable, Sendable, Hashable {
    public var merchantOp: String
    public var merchant: String
    public var amountOp: String
    public var from: String
    public var to: String
    public var accountIds: [String]
    public var categoryId: String
    public var rename: String
    public var paybackCategoryId: String
    public var tagIds: [String]
    public var hide: Bool
    public var statement: String

    public mutating func add(_ field: String) {
        if field == "amount" { amountOp = "gt" }
        if field == "hide" { hide = true }
    }

    public mutating func remove(_ field: String) {
        switch field {
        case "statement": statement = ""
        case "amount": (amountOp, from, to) = ("any", "", "")
        case "account": accountIds = []
        case "category": categoryId = ""
        case "rename": rename = ""
        case "payback": paybackCategoryId = ""
        case "tags": tagIds = []
        case "hide": hide = false
        default: break
        }
    }
}

public struct RuleRowData: Codable, Sendable, Equatable, Identifiable {
    public var id: String
    public var index: Int
    public var number: String
    public var title: String
    public var conditions: [String]
    public var category: String?
    public var icon: String?
    public var notes: [String]
    public var status: String?
    public var matches: String
    public var unused: Bool
}

public struct RuleListView: Codable, Sendable, Equatable {
    public var rows: [RuleRowData]
    public var unused: [RuleRowData]
    public var unusedTitle: String?
    public var empty: String?
}

public struct RulePageParams: Encodable, Sendable, Hashable {
    public var id: String
    public var all: Bool

    public init(id: String, all: Bool) {
        self.id = id
        self.all = all
    }
}

public struct RulePageView: Codable, Sendable, Equatable {
    public struct When: Codable, Sendable, Equatable {
        public var lead: String
        public var main: String
        public var extras: [String]
    }

    public struct Then: Codable, Sendable, Equatable {
        public struct Category: Codable, Sendable, Equatable {
            public var id: String
            public var name: String
        }

        public var category: Category?
        public var notes: [String]
        public var none: Bool
    }

    public var id: String
    public var missing: String?
    public var title: String?
    public var icon: String?
    public var when: When?
    public var then: Then?
    public var figure: ObjectFigure?
    public var chart: ObjectChart?
    public var empty: String?
    public var more: Bool?
    public var visits: [TransactionRowData]?
}

public struct RuleEditorParams: Encodable, Sendable, Hashable {
    public var id: String?
    public var draft: RuleDraft?
    public var shown: [String]?
    public var all: Bool

    public init(id: String?, draft: RuleDraft? = nil, shown: [String]? = nil, all: Bool = false) {
        self.id = id
        self.draft = draft
        self.shown = shown
        self.all = all
    }
}

public struct RuleEditorView: Codable, Sendable, Equatable {
    public struct Issues: Codable, Sendable, Equatable {
        public var merchant: String?
        public var statement: String?
        public var amount: String?
        public var account: String?
        public var category: String?
        public var rename: String?
        public var payback: String?
        public var tags: String?
    }

    public struct Option: Codable, Sendable, Equatable {
        public var value: String
        public var label: String
    }

    public struct Tag: Codable, Sendable, Equatable, Identifiable {
        public var id: String
        public var name: String
        public var selected: Bool
    }

    public struct Match: Codable, Sendable, Equatable, Identifiable {
        public var id: String
        public var title: String
        public var detail: String
        public var amount: Amount
    }

    public struct Matches: Codable, Sendable, Equatable {
        public var count: String
        public var rows: [Match]
        public var more: String?
    }

    public var title: String
    public var missing: String?
    public var draft: RuleDraft
    public var shown: [String]
    public var issues: Issues
    public var valid: Bool
    public var previous: String?
    public var conditions: [Option]
    public var actions: [Option]
    public var category: String
    public var payback: String
    public var account: String
    public var accounts: [NamedId]
    public var tags: [Tag]
    public var matches: Matches
}
