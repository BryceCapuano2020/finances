public struct Demo: Codable, Sendable, Equatable {
    public var text: String
    public var today: String
}

public struct PendingEdit: Decodable, Sendable, Equatable {
    public var token: Int
    public var label: String
    public var request: ApiRequest
    public var reread: Bool
}

public protocol FinanceLogic: Sendable {
    func today(timeZone: String) async throws -> String
    func demo() async throws -> Demo
    func open(_ text: String, today: String, since: Int?) async throws -> Bool
    func mark() async throws -> Int
    func view<View: Decodable & Sendable>(_ name: String, _ params: some Encodable & Sendable) async throws -> View
    func edit(_ name: String, _ input: some Encodable & Sendable) async throws -> PendingEdit
    func confirm(_ token: Int) async
    func revert(_ token: Int) async
    func savedText() async throws -> String
    func close() async
}
