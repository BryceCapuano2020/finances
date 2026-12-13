public enum MoneyStyle: String, Codable, Sendable {
    case dollars, cents, signed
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
}
