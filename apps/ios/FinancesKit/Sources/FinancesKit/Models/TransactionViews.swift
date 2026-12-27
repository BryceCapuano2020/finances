public struct Amount: Codable, Sendable, Equatable {
    public var text: String
    public var tone: ChipTone?

    public init(text: String, tone: ChipTone?) {
        self.text = text
        self.tone = tone
    }
}

public struct ListFigure: Codable, Sendable, Equatable {
    public var label: String
    public var amount: Amount
}

public struct ListAnswer: Codable, Sendable, Hashable {
    public struct Total: Codable, Sendable, Hashable {
        public var label: String
        public var cents: Int
    }

    public var path: String
    public var total: Total?
}

public struct LabeledValue: Codable, Sendable, Equatable {
    public var label: String
    public var value: String
}

public struct BankHit: Codable, Sendable, Equatable {
    public var before: String
    public var match: String
    public var after: String
}

public struct TransactionRowData: Codable, Sendable, Equatable, Identifiable {
    public var id: String
    public var title: String
    public var memo: String?
    public var hit: BankHit?
    public var venmo: Bool
    public var date: String
    public var icon: String?
    public var initials: String
    public var logoUrl: String?
    public var reviewed: Bool
    public var inReview: Bool
    public var pending: Bool
    public var excluded: Bool
    public var tags: [String]
    public var category: Amount
    public var amount: Amount
    public var net: LabeledValue?
    public var opens: String?
}

public struct NamedId: Codable, Sendable, Equatable, Identifiable {
    public var id: String
    public var name: String
}

public struct TransactionsQuery: Codable, Sendable, Hashable {
    public var text: String?
    public var accountIds: [String]?
    public var categoryIds: [String]?
    public var tagIds: [String]?
    public var from: String?
    public var to: String?
    public var reviewed: Bool?
    public var direction: String?
    public var minCents: Int?
    public var maxCents: Int?

    public init() {}

    public mutating func remove(_ key: String) {
        switch key {
        case "accountIds": accountIds = nil
        case "categoryIds": categoryIds = nil
        case "tagIds": tagIds = nil
        case "direction": direction = nil
        case "reviewed": reviewed = nil
        case "dates": from = nil; to = nil
        case "minCents": minCents = nil
        case "maxCents": maxCents = nil
        default: break
        }
    }
}

public struct TransactionsParams: Encodable, Sendable, Hashable {
    public var query: TransactionsQuery
    public var group: String
    public var limit: Int
    public var demo: Bool
    public var answered: ListAnswer?

    public init(
        query: TransactionsQuery = TransactionsQuery(), group: String = "day", limit: Int = 100,
        demo: Bool = false, answered: ListAnswer? = nil
    ) {
        self.query = query
        self.group = group
        self.limit = limit
        self.demo = demo
        self.answered = answered
    }
}

public struct TransactionPicksView: Codable, Sendable, Equatable {
    public var ids: [String]
    public var splits: [String]
    public var all: Bool
    public var limit: Int
    public var full: String
}

public struct TransactionPicksParams: Encodable, Sendable, Hashable {
    public var query: TransactionsQuery
    public var group: String
    public var collapsed: Set<String>

    public init(query: TransactionsQuery, group: String, collapsed: Set<String>) {
        self.query = query
        self.group = group
        self.collapsed = collapsed
    }
}

public struct TransactionsView: Codable, Sendable, Equatable {
    public struct Person: Codable, Sendable, Equatable {
        public var name: String
        public var initials: String
    }

    public struct Chip: Codable, Sendable, Equatable {
        public var key: String
        public var label: String
    }

    public struct Account: Codable, Sendable, Equatable, Identifiable {
        public var id: String
        public var name: String
        public var accountIds: [String]
    }

    public struct Preset: Codable, Sendable, Equatable {
        public var name: String
        public var from: String
        public var to: String
        public var selected: Bool
    }

    public struct Filters: Codable, Sendable, Equatable {
        public var query: TransactionsQuery
        public var active: Bool
        public var chips: [Chip]
        public var accounts: [Account]
        public var categories: [NamedId]
        public var tags: [NamedId]
        public var presets: [Preset]
    }

    public struct Group: Codable, Sendable, Equatable {
        public var key: String
        public var title: String
        public var count: Int?
        public var total: Amount?
        public var rows: [TransactionRowData]
    }

    public var title: String
    public var toReview: String?
    public var filters: Filters
    public var grouping: String
    public var groups: [Group]
    public var more: Bool
    public var empty: String?
    public var people: [Person]
    public var listTotalPath: String?
    public var listTotal: ListFigure?
}

public struct TransactionPageView: Codable, Sendable, Equatable {
    public struct Source: Codable, Sendable, Equatable {
        public var label: String
        public var value: String
    }

    public struct Category: Codable, Sendable, Equatable {
        public var id: String?
        public var name: String
    }

    public struct Split: Codable, Sendable, Equatable {
        public var category: String
        public var categoryId: String?
        public var amount: String
    }

    public struct Rule: Codable, Sendable, Equatable {
        public var id: String
        public var label: String
        public var name: String?
    }

    public struct Linked: Codable, Sendable, Equatable {
        public var id: String
        public var title: String
        public var date: String
        public var amount: String
    }

    public struct Payback: Codable, Sendable, Equatable {
        public var label: String
        public var choices: [Choice]?
        public var linked: Linked?
    }

    public struct Choice: Codable, Sendable, Equatable, Identifiable {
        public var id: String
        public var title: String
        public var hint: String
    }

    public struct Net: Codable, Sendable, Equatable {
        public var label: String
        public var value: String
        public var details: String
    }

    public struct Toggle: Codable, Sendable, Equatable {
        public var key: String
        public var label: String
        public var on: Bool
    }

    public var id: String?
    public var missing: String?
    public var month: String?
    public var title: String?
    public var memo: String?
    public var venmo: Bool?
    public var icon: String?
    public var logoUrl: String?
    public var person: String?
    public var merchantId: String?
    public var amount: Amount?
    public var badge: String?
    public var source: [Source]?
    public var merchant: String?
    public var date: String?
    public var today: String?
    public var dateLabel: String?
    public var manualAmount: Bool?
    public var category: Category?
    public var splits: [Split]?
    public var rule: Rule?
    public var payback: Payback?
    public var net: Net?
    public var tags: [NamedId]?
    public var notes: String?
    public var toggles: [Toggle]?
    public var addBill: String?
    public var deleteEffects: String?

    public func isOn(_ key: String) -> Bool {
        toggles?.first { $0.key == key }?.on ?? false
    }
}

public struct CategoryChoicesView: Codable, Sendable, Equatable {
    public struct Choice: Codable, Sendable, Equatable {
        public var id: String?
        public var name: String
        public var group: String
        public var icon: String?
        public var selected: Bool
    }

    public var rows: [Choice]
}

public struct CategoryChoicesParams: Encodable, Sendable, Hashable {
    public let current: String?
    public let text: String
    public let unmarked: Bool
    public let unset: String?

    public init(current: String?, text: String = "", unmarked: Bool = false, unset: String? = nil) {
        self.current = current
        self.text = text
        self.unmarked = unmarked
        self.unset = unset
    }
}

public struct TagChoicesView: Codable, Sendable, Equatable {
    public struct Choice: Codable, Sendable, Equatable, Identifiable {
        public var id: String
        public var name: String
        public var selected: Bool
    }

    public var rows: [Choice]
    public var create: String?
    public var problem: String?
}

public struct TagChoicesParams: Encodable, Sendable, Hashable {
    public let id: String?
    public let text: String

    public init(id: String?, text: String = "") {
        self.id = id
        self.text = text
    }
}
