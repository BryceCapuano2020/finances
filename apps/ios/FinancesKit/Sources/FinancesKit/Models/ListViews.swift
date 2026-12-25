public struct SavedFiltersView: Codable, Sendable, Equatable {
    public struct Filter: Codable, Sendable, Equatable, Identifiable {
        public var id: String
        public var name: String
        public var on: Bool
        public var query: TransactionsQuery?
        public var note: String?
    }

    public var canSave: Bool
    public var problem: String?
    public var filters: [Filter]
}

public struct SavedFiltersParams: Encodable, Sendable, Hashable {
    public var query: TransactionsQuery
    public var name: String?

    public init(query: TransactionsQuery, name: String? = nil) {
        self.query = query
        self.name = name
    }
}

public struct AmountView: Codable, Sendable, Equatable {
    public var cents: Int?
    public var text: String
}

public struct AmountParams: Encodable, Sendable, Hashable {
    public var text: String?
    public var cents: Int?

    public init(_ text: String) {
        self.text = text
    }

    public init(cents: Int) {
        self.cents = cents
    }
}
