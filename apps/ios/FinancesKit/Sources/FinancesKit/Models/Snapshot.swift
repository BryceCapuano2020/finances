public struct ViewSettings: Codable, Sendable, Equatable {
    public enum SpendingChart: String, Codable, Sendable { case flexible, difference, band }
    public enum CompareTo: String, Codable, Sendable { case usual, previous, lastYear }
    public var spendingChart: SpendingChart
    public var compareTo: CompareTo
}

public struct Snapshot: Codable, Sendable, Equatable {
    public var asOf: String
    public var accounts: [Account]
    public var categories: [Category]
    public var transactions: [Transaction]
    public var budget: [BudgetLine]
    public var recurring: [RecurringStream]
    public var schedule: [ScheduleEntry]?
    public var rules: [Rule]
    public var holdings: [Holding]
    public var transferPairs: [TransferPair]?
    public var rejectedPairIds: [String]?
    public var paybackLinks: [PaybackLink]?
    public var tags: [Tag]?
    public var budgetSettings: BudgetSettings?
    public var bufferTargetCents: Cents?
    public var viewSettings: ViewSettings?

    public static let empty = Snapshot(
        asOf: "", accounts: [], categories: [], transactions: [], budget: [],
        recurring: [], rules: [], holdings: []
    )
}
