public struct BudgetLine: Codable, Sendable, Equatable {
    public var month: String
    public var categoryId: String
    public var plannedCents: Cents
    public var rolloverCents: Cents
}

public struct SinkingFund: Codable, Sendable, Equatable {
    public var categoryId: String
    public var targetCents: Cents
    public var dueDate: String
}

public struct BudgetSettings: Codable, Sendable, Equatable {
    public var savingsTargetCents: Cents
    public var offCategoryIds: [String]
    public var sinkingFunds: [SinkingFund]
}

public enum Cadence: String, Codable, Sendable {
    case weekly, biweekly, semimonthly, monthly, quarterly, annual
}

public struct RecurringStream: Codable, Sendable, Equatable {
    public var id: String
    public var merchant: String
    public var cadence: Cadence
    public var amountCents: Cents
    @Nullable public var accountId: String?
    @Nullable public var categoryId: String?
    @Nullable public var lastDate: String?
    @Nullable public var nextDate: String?
}

public struct Goal: Codable, Sendable, Equatable {
    public var id: String
    public var name: String
    public var targetCents: Cents
    public var currentCents: Cents
    public var monthlyPlannedCents: Cents
    public var accountIds: [String]?
    public var targetMonth: String?
}
