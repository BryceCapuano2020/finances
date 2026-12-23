public enum CategoryKind: String, Codable, Sendable {
    case income, expense, transfer
}

public struct CategoryRef: Codable, Sendable, Equatable, Identifiable {
    public var id: String
    public var name: String
    public var group: String
    public var kind: CategoryKind
}

public struct Amount: Codable, Sendable, Equatable {
    public var text: String
    public var tone: ChipTone
}

public struct Row: Codable, Sendable, Equatable, Identifiable {
    public var id: String
    public var title: String
    public var date: String
    public var amount: Amount
    public var category: CategoryRef?
    public var categoryName: String
}

public struct RowsView: Codable, Sendable, Equatable {
    public var rows: [Row]
}

public struct TransactionView: Codable, Sendable, Equatable {
    public struct Detail: Codable, Sendable, Equatable {
        public var id: String
        public var title: String
        public var date: String
        public var amount: Amount
        public var category: CategoryRef?
        public var categoryName: String
        public var account: String
        public var reviewed: Bool
        public var statement: String
        public var notes: String
    }

    public var transaction: Detail?
}

public struct OverviewView: Codable, Sendable, Equatable {
    public struct Flexible: Codable, Sendable, Equatable {
        public var ofLabel: String?
        public var leftLabel: String?
        public var daysLabel: String?
        public var usedFraction: Double?
        public var over: Bool
    }

    public struct Bills: Codable, Sendable, Equatable {
        public var left: String
        public var nextLabel: String?
    }

    public var spent: String
    public var flexible: Flexible?
    public var bills: Bills?
}

public struct BudgetView: Codable, Sendable, Equatable {
    public struct Section: Codable, Sendable, Equatable {
        public struct Line: Codable, Sendable, Equatable, Identifiable {
            public var id: String
            public var name: String
            public var planned: String?
            public var category: CategoryRef?
        }

        public var key: String
        public var label: String
        public var rows: [Line]
    }

    public var sections: [Section]
}

public struct AccountLine: Codable, Sendable, Equatable, Identifiable {
    public var id: String
    public var name: String
    public var institution: String
    public var balance: String
}

public struct AccountGroup: Codable, Sendable, Equatable {
    public var title: String
    public var accounts: [AccountLine]
}

public struct WealthView: Codable, Sendable, Equatable {
    public var netWorth: String
    public var groups: [AccountGroup]
}

public struct AccountsView: Codable, Sendable, Equatable {
    public var groups: [AccountGroup]
}

public struct AccountPageView: Codable, Sendable, Equatable {
    public struct Page: Codable, Sendable, Equatable {
        public var id: String
        public var name: String
        public var institution: String
        public var balance: String
        public var type: String
        public var subtype: String
        public var mask: String?
    }

    public var account: Page?
}

public struct CategoriesView: Codable, Sendable, Equatable {
    public struct Group: Codable, Sendable, Equatable {
        public var title: String
        public var rows: [CategoryRef]
    }

    public var groups: [Group]
}

public struct CategoryView: Codable, Sendable, Equatable {
    public var category: CategoryRef?
}

public struct RuleLine: Codable, Sendable, Equatable, Identifiable {
    public var id: String
    public var summary: String
    public var category: String
}

public struct RulesView: Codable, Sendable, Equatable {
    public var rows: [RuleLine]
}

public struct RuleView: Codable, Sendable, Equatable {
    public var rule: RuleLine?
}

public struct FirstRowView: Codable, Sendable, Equatable {
    public var kind: String?
    public var id: String?
}

public struct NoParams: Encodable, Sendable, Hashable {
    public init() {}
}

public struct IdParams: Encodable, Sendable, Hashable {
    public let id: String

    public init(_ id: String) {
        self.id = id
    }
}

public struct PeriodParams: Encodable, Sendable, Hashable {
    public let period: Period

    public init(_ period: Period) {
        self.period = period
    }
}

public struct PageParams: Encodable, Sendable, Hashable {
    public let page: String

    public init(_ page: String) {
        self.page = page
    }
}
