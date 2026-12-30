public struct Demo: Codable, Sendable, Equatable {
    public var text: String
    public var today: String
}

public struct PendingEdit: Decodable, Sendable, Equatable {
    public var token: Int
    public var label: String?
    public var requests: [ApiRequest]
    public var id: String?
    public var row: String?
    public var reread: Bool
}

public struct OlderPage: Decodable, Sendable, Equatable {
    public struct Request: Decodable, Sendable, Equatable {
        public var method: ApiRequest.Method
        public var path: String
    }

    public var request: Request?
}

public protocol FinanceLogic: Sendable {
    func today(timeZone: String) async throws -> String
    func demo() async throws -> Demo
    func open(_ text: String, today: String, since: Int?) async throws -> Bool
    func mark() async throws -> Int
    func view<View: Decodable & Sendable>(_ name: String, _ params: some Encodable & Sendable) async throws -> View
    func edit(_ name: String, _ input: some Encodable & Sendable) async throws -> PendingEdit
    @discardableResult
    func confirm(_ token: Int, _ replies: [String]) async -> String?
    func revert(_ token: Int) async
    func olderRequest(_ params: some Encodable & Sendable) async throws -> OlderPage
    func addOlder(_ params: some Encodable & Sendable, _ page: String) async throws
    func rereadStart() async throws -> OlderPage
    func rereadAdd(_ page: String) async throws -> OlderPage
    func put(_ name: String, _ list: String) async throws
    func putLonger(_ text: String) async throws
    func historyRequest(retry: Bool) async throws -> OlderPage
    func putHistory(_ text: String) async throws
    func savedText() async throws -> String
    func close() async
}
