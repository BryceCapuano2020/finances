public struct OverviewText: Codable, Sendable, Equatable {
    public struct Flexible: Codable, Sendable, Equatable {
        public var ofLabel: String?
        public var leftLabel: String?
        public var daysLabel: String?
        public var usedFraction: Double?
        public var over: Bool
    }

    public struct Bills: Codable, Sendable, Equatable {
        public var left: String
        public var nextLabel: String?
    }

    public var spent: String
    public var flexible: Flexible?
    public var bills: Bills?
}

public struct BudgetSection: Codable, Sendable, Equatable {
    public struct Row: Codable, Sendable, Equatable {
        public var id: String
        public var name: String
        public var planCents: Cents
    }

    public var key: String
    public var label: String
    public var rows: [Row]
}

struct OverviewInput: Encodable {
    var snapshot: Snapshot
    var period: Period
    var today: String
}

struct AccountInput: Encodable {
    var account: Account
}

struct PlanOptions: Encodable {
    var today: String
}

struct PlanOutput: Decodable {
    var sections: [BudgetSection]
}

struct QueueItem: Decodable {
    var transaction: Transaction
}

struct DateRange: Encodable {
    var from: String
    var to: String
}

extension SharedLogic {
    public func overview(_ snapshot: Snapshot, period: Period, today: String) throws -> OverviewText {
        try invoke("overview", OverviewInput(snapshot: snapshot, period: period, today: today))
    }

    public func balanceText(_ account: Account) throws -> String {
        try (invoke("accountBalance", AccountInput(account: account)) as FormatOutput).text
    }

    public func listedAccounts(_ accounts: [Account]) throws -> [Account] {
        try accounts.filter { try !(core("isImportedTotal", CoreArgs($0)) as Bool) }
    }

    public func reviewQueue(_ snapshot: Snapshot) throws -> [Transaction] {
        try (core("reviewQueue", CoreArgs(snapshot)) as [QueueItem]).map(\.transaction)
    }

    public func transactions(_ snapshot: Snapshot, in period: Period) throws -> [Transaction] {
        let posted: [Transaction] = try core("withoutPostedPending", CoreArgs(snapshot.transactions))
        let range = DateRange(from: period.start, to: period.end)
        let shown: [Transaction] = try core("filterTransactions", CoreArgs(posted, range, snapshot.categories))
        return shown.sorted { $0.date > $1.date }
    }

    public func budgetSections(_ snapshot: Snapshot, period: Period, today: String) throws -> [BudgetSection] {
        let month = String(period.start.prefix(7))
        return try (core("planView", CoreArgs(snapshot, month, PlanOptions(today: today))) as PlanOutput).sections
    }
}
