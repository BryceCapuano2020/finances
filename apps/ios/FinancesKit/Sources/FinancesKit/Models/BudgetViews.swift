public struct BudgetCell: Codable, Sendable, Equatable, Identifiable {
    public var key: String
    public var name: String
    public var text: String?
    public var input: String
    public var editable: Bool
    public var id: String { key }
}

public struct CompareMark: Codable, Sendable, Equatable {
    public var arrow: String
    public var amount: String
    public var tone: String
}

public struct BudgetView: Codable, Sendable, Equatable {
    public struct Choice: Codable, Sendable, Equatable {
        public var value: String
        public var label: String
        public var selected: Bool
    }

    public struct Tile: Codable, Sendable, Equatable {
        public var label: String
        public var value: String
        public var over: Bool
        public var chip: CompareMark?
    }

    public struct Line: Codable, Sendable, Equatable {
        public var label: String
        public var value: String
    }

    public struct Bar: Codable, Sendable, Equatable {
        public var fill: Double
        public var spill: Double
        public var tick: Double?
    }

    public struct Row: Codable, Sendable, Equatable, Identifiable {
        public var key: String
        public var id: String
        public var name: String
        public var icon: String
        public var opens: Bool
        public var spent: ViewText
        public var bar: Bar?
        public var cell: BudgetCell?
        public var rollover: String?
        public var left: Line?
        public var over: String?
        public var average: Line?
        public var chip: CompareMark?
        public var canTurnOff: Bool
    }

    public struct Group: Codable, Sendable, Equatable {
        public var key: String
        public var title: String
        public var aside: String?
        public var quiet: Bool
        public var rows: [Row]
    }

    public struct BillRow: Codable, Sendable, Equatable {
        public var key: String
        public var id: String
        public var opensId: String
        public var name: String
        public var icon: String
        public var opens: String?
        public var month: String
        public var due: String?
        public var spent: String?
        public var amount: String?
        public var cell: BudgetCell?
        public var status: String?
        public var statusLabel: String?
        public var canTurnOff: Bool
    }

    public struct Bills: Codable, Sendable, Equatable {
        public var title: String
        public var paid: String
        public var rows: [BillRow]
    }

    public struct Fund: Codable, Sendable, Equatable, Identifiable {
        public var id: String
        public var name: String
        public var icon: String
        public var due: String
        public var dueLabel: String
        public var target: BudgetCell
        public var saved: String
        public var monthly: String
    }

    public struct Funds: Codable, Sendable, Equatable {
        public var title: String
        public var rows: [Fund]
        public var candidates: [NamedId]
        public var defaultDue: String
    }

    public struct Offer: Codable, Sendable, Equatable {
        public var enabled: Bool
    }

    public var month: String
    public var label: String
    public var closed: Bool
    public var fresh: Bool
    public var views: [Choice]
    public var tiles: [Tile]
    public var third: Line?
    public var suggest: Offer?
    public var flexible: Group?
    public var bills: Bills?
    public var nonMonthly: Group?
    public var unplanned: Group?
    public var unused: Group?
    public var turnedOff: [NamedId]
    public var funds: Funds
}

public struct BudgetSuggestView: Codable, Sendable, Equatable {
    public struct Line: Codable, Sendable, Equatable, Identifiable {
        public var id: String
        public var name: String
        public var text: String
        public var input: String
        public var error: String?
    }

    public var title: String
    public var planned: String
    public var lines: [Line]
}

public struct BudgetParams: Encodable, Sendable, Hashable {
    public var month: String
    public var keep: [String]
    public var opened: Bool

    public init(month: String, keep: [String] = [], opened: Bool = false) {
        self.month = month
        self.keep = keep
        self.opened = opened
    }
}

public struct SuggestParams: Encodable, Sendable, Hashable {
    public var month: String
    public var draft: [String: String]

    public init(month: String, draft: [String: String] = [:]) {
        self.month = month
        self.draft = draft
    }
}
