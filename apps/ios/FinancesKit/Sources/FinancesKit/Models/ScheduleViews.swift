public struct ScheduleView: Codable, Sendable, Equatable {
    public var longer: OverviewView.Longer?
    public struct Offer: Codable, Sendable, Equatable {
        public var reason: String
        public var text: String
    }

    public struct Row: Codable, Sendable, Equatable, Identifiable {
        public var id: String
        public var title: String
        public var icon: String
        public var sub: String
        public var caution: Bool
        public var amount: Amount
        public var date: String
        public var status: Amount?
        public var canConfirm: Bool
        public var needsCadence: Bool
        public var canEnd: Bool
        public var offers: [Offer]
    }

    public struct Group: Codable, Sendable, Equatable {
        public var key: String
        public var label: String
        public var rows: [Row]
    }

    public struct ConfirmAll: Codable, Sendable, Equatable {
        public var label: String
        public var ids: [String]
    }

    public var title: String
    public var empty: String?
    public var confirmAll: ConfirmAll?
    public var groups: [Group]
}

public struct ScheduleDraft: Codable, Sendable, Hashable {
    public var kind: String
    public var name: String
    public var amount: String
    public var varies: Bool
    public var choice: String
    public var next: String
    public var second: String
    public var accountId: String
    public var categoryId: String
    public var endsOn: String
}

public struct ScheduleForm: Codable, Sendable, Equatable {
    public struct Option: Codable, Sendable, Equatable {
        public var value: String
        public var label: String
    }

    public var id: String?
    public var title: String
    public var today: String
    public var base: ScheduleDraft
    public var draft: ScheduleDraft
    public var kinds: [Option]
    public var choices: [Option]
    public var days: [Option]
    public var accounts: [Option]
    public var categories: [Option]
    public var canDismiss: Bool
    public var canEnd: Bool
    public var canDelete: Bool
}

public struct ScheduleFormParams: Encodable, Sendable, Hashable {
    public var id: String?
    public var base: ScheduleDraft?
    public var draft: ScheduleDraft?

    public init(id: String?, base: ScheduleDraft? = nil, draft: ScheduleDraft? = nil) {
        self.id = id
        self.base = base
        self.draft = draft
    }
}

public struct BillPageView: Codable, Sendable, Equatable {
    public struct Status: Codable, Sendable, Equatable {
        public var key: String
        public var label: String
    }

    public struct Payment: Codable, Sendable, Equatable, Identifiable {
        public var id: String
        public var date: String
        public var amount: String
    }

    public struct Page: Codable, Sendable, Equatable {
        public var name: String
        public var icon: String
        public var figure: LabeledValue
        public var merchant: String
        public var due: String
        public var status: Status
        public var plan: BudgetCell?
        public var category: NamedId?
        public var month: String
        public var payments: [Payment]
        public var canNotABill: Bool
    }

    public var missing: String?
    public var page: Page?
}

public struct BillParams: Encodable, Sendable, Hashable {
    public var id: String
    public var month: String

    public init(id: String, month: String) {
        self.id = id
        self.month = month
    }
}
