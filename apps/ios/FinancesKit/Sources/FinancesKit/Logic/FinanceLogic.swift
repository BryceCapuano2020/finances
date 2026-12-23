public enum MoneyStyle: String, Codable, Sendable {
    case dollars, cents, signed, balance
}

public struct Demo: Codable, Sendable, Equatable {
    public var snapshot: Snapshot
    public var today: String
}

public protocol FinanceLogic: Sendable {
    func version() async throws -> String
    func today(timeZone: String) async throws -> String
    func demo() async throws -> Demo
    func rooms(snapshot: Snapshot, today: String) async throws -> RoomFigures
    func format(cents: Cents, style: MoneyStyle) async throws -> String
    func overview(_ snapshot: Snapshot, period: Period, today: String) async throws -> OverviewText
    func balanceText(_ account: Account) async throws -> String
    func listedAccounts(_ accounts: [Account]) async throws -> [Account]
    func reviewQueue(_ snapshot: Snapshot) async throws -> [Transaction]
    func transactions(_ snapshot: Snapshot, in period: Period) async throws -> [Transaction]
    func budgetSections(_ snapshot: Snapshot, period: Period, today: String) async throws -> [BudgetSection]
}
