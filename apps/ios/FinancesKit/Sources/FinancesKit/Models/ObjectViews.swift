public struct CompareBadge: Codable, Sendable, Equatable {
    public var arrow: String
    public var amount: String
    public var tone: String
    public var versus: String
}

public struct ObjectFigure: Codable, Sendable, Equatable {
    public var label: String
    public var value: String
    public var tone: ChipTone?
}

public struct ObjectChart: Codable, Sendable, Equatable {
    public struct Bar: Codable, Sendable, Equatable, Identifiable {
        public var key: String
        public var label: String
        public var value: String
        public var short: String
        public var height: Double
        public var outline: Double
        public var over: Bool
        public var selected: Bool
        public var id: String { key }
    }

    public var title: String
    public var rhythm: Bool
    public var average: LabeledValue?
    public var averageAt: Double?
    public var planAt: Double?
    public var bars: [Bar]
}

public struct MerchantParams: Encodable, Sendable, Hashable {
    public var id: String
    public var rhythm: Bool
    public var month: String?

    public init(id: String, rhythm: Bool, month: String? = nil) {
        self.month = month
        self.id = id
        self.rhythm = rhythm
    }
}

public struct MerchantPageView: Codable, Sendable, Equatable {
    public struct Category: Codable, Sendable, Equatable {
        public var id: String
        public var name: String
    }

    public struct Rule: Codable, Sendable, Equatable {
        public var id: String
        public var label: String
    }

    public struct Offer: Codable, Sendable, Equatable {
        public var transactionId: String
        public var label: String
        public var matches: String
    }

    public var id: String
    public var missing: String?
    public var name: String?
    public var renames: String?
    public var logoUrl: String?
    public var icon: String?
    public var figure: ObjectFigure?
    public var chip: CompareBadge?
    public var category: Category?
    public var rule: Rule?
    public var offer: Offer?
    public var chart: ObjectChart?
    public var paybacks: [TransactionRowData]?
    public var visits: [TransactionRowData]?
}

public struct PersonParams: Encodable, Sendable, Hashable {
    public var id: String
    public var direction: String?
    public var all: Bool

    public init(id: String, direction: String?, all: Bool) {
        self.id = id
        self.direction = direction
        self.all = all
    }
}

public struct PersonPageView: Codable, Sendable, Equatable {
    public struct Direction: Codable, Sendable, Equatable {
        public var key: String
        public var label: String
    }

    public var id: String
    public var missing: String?
    public var name: String?
    public var initials: String?
    public var empty: String?
    public var figure: ObjectFigure?
    public var totals: [ObjectFigure]?
    public var direction: String?
    public var directions: [Direction]?
    public var chart: ObjectChart?
    public var visits: [TransactionRowData]?
    public var more: Bool?
    public var loading: Bool?
    public var failed: String?
    public var longer: OverviewView.Longer?
}

public struct CategoryDraft: Codable, Sendable, Equatable, Hashable {
    public var id: String
    public var name: String
    public var group: String
    public var kind: String
    public var variability: String?
    public var rollover: Bool
    public var emoji: String
    public var disabled: Bool
    public var defaultName: String?
}

public struct CategoryCheck: Codable, Sendable, Equatable {
    public var taken: String?
    public var valid: Bool
}

public struct CategoryDraftParams: Encodable, Sendable, Hashable {
    public var draft: CategoryDraft

    public init(_ draft: CategoryDraft) {
        self.draft = draft
    }
}

public struct CategoryPageParams: Encodable, Sendable, Hashable {
    public var id: String
    public var month: String?

    public init(id: String, month: String?) {
        self.id = id
        self.month = month
    }
}

public struct CategoryPageView: Codable, Sendable, Equatable {
    public struct Plan: Codable, Sendable, Equatable {
        public var label: String
        public var value: String
        public var cents: Int
        public var readOnly: Bool
    }

    public struct Merchant: Codable, Sendable, Equatable, Identifiable {
        public var id: String
        public var name: String
        public var amount: String
    }

    public struct Merchants: Codable, Sendable, Equatable {
        public var title: String
        public var rows: [Merchant]
        public var loading: Bool?
        public var failed: String?
    }

    public struct Day: Codable, Sendable, Equatable {
        public var date: String
        public var title: String
        public var total: String?
        public var rows: [TransactionRowData]
    }

    public struct Choice: Codable, Sendable, Equatable {
        public var value: String
        public var label: String
    }

    public struct Target: Codable, Sendable, Equatable, Identifiable {
        public var id: String
        public var name: String
        public var group: String
    }

    public struct Edit: Codable, Sendable, Equatable {
        public var draft: CategoryDraft
        public var groups: [String]
        public var kinds: [Choice]
        public var variability: [Choice]
        public var targets: [Target]
    }

    public var id: String
    public var missing: String?
    public var name: String?
    public var group: String?
    public var icon: String?
    public var month: String?
    public var figure: ObjectFigure?
    public var over: String?
    public var chip: CompareBadge?
    public var plan: Plan?
    public var average: LabeledValue?
    public var chart: ObjectChart?
    public var topMonth: Merchants?
    public var topYear: Merchants?
    public var longer: OverviewView.Longer?
    public var empty: String?
    public var days: [Day]?
    public var edit: Edit?
}

public struct HistoryParams: Encodable, Sendable, Hashable {
    public var kind: String
    public var id: String
    public var page: String?

    public init(kind: String, id: String, page: String?) {
        self.kind = kind
        self.id = id
        self.page = page
    }
}

public struct ObjectHistoryView: Codable, Sendable, Equatable {
    public struct Row: Codable, Sendable, Equatable, Identifiable {
        public var id: String
        public var date: String
        public var field: String?
        public var from: String?
        public var to: String?
        public var what: String
        public var actor: String
        public var state: String?
        public var undo: Bool
    }

    public var empty: String?
    public var rows: [Row]
}
