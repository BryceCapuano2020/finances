public struct MerchantMatch: Codable, Sendable, Equatable {
    public enum Op: String, Codable, Sendable { case eq, contains }
    public var op: Op
    public var value: String
}

public struct AmountMatch: Codable, Sendable, Equatable {
    public enum Op: String, Codable, Sendable { case eq, gt, lt, between }
    public var op: Op
    public var cents: Cents
    public var toCents: Cents?
}

public struct RuleCriteria: Codable, Sendable, Equatable {
    public var merchant: MerchantMatch?
    public var statementContains: String?
    public var amount: AmountMatch?
    public var accountIds: [String]?
}

public struct RuleActions: Codable, Sendable, Equatable {
    public var setCategoryId: String?
    public var setMerchant: String?
    public var addTags: [String]?
    public var linkGoalId: String?
    public var paybackCategoryId: String?
    public var hide: Bool?
}

public struct Rule: Codable, Sendable, Equatable {
    public var id: String
    public var criteria: RuleCriteria
    public var actions: RuleActions
}
