public struct RowPatch: Codable, Sendable, Equatable {
    public var categoryId: String??
    public var reviewed: Bool?
    public var countAsSpending: Bool??
    public var merchant: String?
    public var notes: String?
    public var date: String?

    public init(
        categoryId: String?? = nil, reviewed: Bool? = nil, countAsSpending: Bool?? = nil,
        merchant: String? = nil, notes: String? = nil, date: String? = nil
    ) {
        self.categoryId = categoryId
        self.reviewed = reviewed
        self.countAsSpending = countAsSpending
        self.merchant = merchant
        self.notes = notes
        self.date = date
    }

    private enum Key: CodingKey {
        case categoryId, reviewed, countAsSpending, merchant, notes, date
    }

    public init(from decoder: Decoder) throws {
        let values = try decoder.container(keyedBy: Key.self)
        categoryId = values.contains(.categoryId) ? .some(try values.decodeIfPresent(String.self, forKey: .categoryId)) : nil
        countAsSpending = values.contains(.countAsSpending)
            ? .some(try values.decodeIfPresent(Bool.self, forKey: .countAsSpending)) : nil
        reviewed = try values.decodeIfPresent(Bool.self, forKey: .reviewed)
        merchant = try values.decodeIfPresent(String.self, forKey: .merchant)
        notes = try values.decodeIfPresent(String.self, forKey: .notes)
        date = try values.decodeIfPresent(String.self, forKey: .date)
    }

    public func encode(to encoder: Encoder) throws {
        var values = encoder.container(keyedBy: Key.self)
        if let categoryId { try values.encode(categoryId, forKey: .categoryId) }
        if let countAsSpending { try values.encode(countAsSpending, forKey: .countAsSpending) }
        try values.encodeIfPresent(reviewed, forKey: .reviewed)
        try values.encodeIfPresent(merchant, forKey: .merchant)
        try values.encodeIfPresent(notes, forKey: .notes)
        try values.encodeIfPresent(date, forKey: .date)
    }
}

public struct ReviewVisit: Codable, Sendable, Hashable {
    public struct Match: Codable, Sendable, Hashable {
        public var chargeId: String
        public var paybackId: String
        public var memo: Bool?
    }

    public var id: String
    public var kind: String
    public var suggestions: [String]
    public var group: String?
    public var match: Match?
}

public struct ReviewParams: Encodable, Sendable, Hashable {
    public var visit: [ReviewVisit]?
    public var cursor: Int?
    public var after: Int?

    public init(visit: [ReviewVisit]? = nil, cursor: Int? = nil, after: Int? = nil) {
        self.visit = visit
        self.cursor = cursor
        self.after = after
    }
}

public struct ReviewView: Codable, Sendable, Equatable {
    public struct Count: Codable, Sendable, Equatable {
        public var value: Int
        public var label: String
    }

    public struct Match: Codable, Sendable, Equatable {
        public var chargeId: String
        public var paybackId: String
        public var title: String
        public var amount: String
        public var patch: RowPatch?
    }

    public struct Action: Codable, Sendable, Equatable {
        public var type: String
        public var label: String
        public var patch: RowPatch?
    }

    public struct Pick: Codable, Sendable, Equatable {
        public var categoryId: String
        public var name: String
        public var selected: Bool
        public var patch: RowPatch?
    }

    public struct Card: Codable, Sendable, Equatable, Identifiable {
        public var id: String
        public var kind: String
        public var compact: Bool
        public var title: String
        public var memo: String?
        public var venmo: Bool
        public var icon: String?
        public var initials: String
        public var person: String?
        public var amount: Amount
        public var date: String
        public var account: String
        public var chips: [String]
        public var match: Match?
        public var actions: [Action]
        public var picks: [Pick]
        public var current: String?
    }

    public struct Next: Codable, Sendable, Equatable, Identifiable {
        public var id: String
        public var index: Int
        public var count: Int
        public var title: String
        public var memo: String?
        public var venmo: Bool
        public var icon: String?
        public var initials: String
        public var amount: Amount
        public var chip: String?
        public var category: String?
    }

    public struct Done: Codable, Sendable, Equatable {
        public var reviewedLabel: String
        public var reviewed: Int
        public var spentLabel: String
        public var spent: String
    }

    public struct Insight: Codable, Sendable, Equatable {
        public var key: String
        public var label: String
        public var link: String
        public var figures: [LabeledValue]
    }

    public var title: String
    public var count: Count?
    public var cursor: Int?
    public var progress: [String]
    public var canPrevious: Bool
    public var canNext: Bool
    public var card: Card?
    public var next: [Next]
    public var done: Done?
    public var insights: [Insight]
    public var visit: [ReviewVisit]
}

public struct ReviewCountView: Codable, Sendable, Equatable {
    public var count: Int
}
