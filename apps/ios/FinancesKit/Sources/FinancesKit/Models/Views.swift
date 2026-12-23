public enum CategoryKind: String, Codable, Sendable {
    case income, expense, transfer
}

public struct CategoryRef: Codable, Sendable, Equatable, Identifiable {
    public var id: String
    public var name: String
    public var group: String
    public var kind: CategoryKind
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

public struct AccountsView: Codable, Sendable, Equatable {
    public var groups: [AccountGroup]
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
