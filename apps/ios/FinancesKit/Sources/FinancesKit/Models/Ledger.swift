public typealias Cents = Int

public enum SourceName: String, Codable, Sendable {
    case plaid, monarch, snaptrade, detected, manual
}

public enum AccountType: String, Codable, Sendable {
    case cash, credit, investment, loan, other
}

public struct Account: Codable, Sendable, Equatable {
    public var id: String
    public var source: SourceName
    public var externalId: String
    public var name: String
    public var institution: String
    public var type: AccountType
    public var subtype: String
    public var balanceCents: Cents
    public var updatedAt: String
    public var closedOn: String?
    public var mask: String?
    public var officialName: String?
    public var userName: String?
    public var hidden: Bool?
}

public enum CategoryKind: String, Codable, Sendable {
    case income, expense, transfer
}

public enum Variability: String, Codable, Sendable {
    case fixed, flexible
    case nonMonthly = "non_monthly"
}

public struct Category: Codable, Sendable, Equatable {
    public var id: String
    public var name: String
    public var group: String
    public var kind: CategoryKind
    @Nullable public var variability: Variability?
    public var rollover: Bool
    public var emoji: String
    public var disabled: Bool
}

public enum CategoryConfidence: String, Codable, Sendable {
    case veryHigh = "very_high"
    case high, medium, low, unknown
}

public struct Transaction: Codable, Sendable, Equatable {
    public var id: String
    public var accountId: String
    public var date: String
    public var amountCents: Cents
    public var merchant: String
    public var rawDescription: String
    @Nullable public var categoryId: String?
    public var categoryFromUser: Bool?
    public var providerCategory: String?
    public var categoryConfidence: CategoryConfidence?
    public var logoUrl: String?
    public var counterparty: String?
    public var tagIds: [String]?
    public var notes: String
    public var pending: Bool
    public var countAsSpending: Bool?
    public var reviewed: Bool
}

public struct Holding: Codable, Sendable, Equatable {
    public var accountId: String
    public var symbol: String
    public var quantity: Double
    public var valueCents: Cents
    @Nullable public var costBasisCents: Cents?
}

public struct Tag: Codable, Sendable, Equatable {
    public var id: String
    public var name: String
}
