public struct AddEntryView: Codable, Sendable, Equatable {
    public struct Account: Codable, Sendable, Equatable, Hashable {
        public let value: String
        public let label: String
        public let hint: String?
    }

    public let title: String
    public let save: String
    public let kinds: [String]
    public let accounts: [Account]
    public let account: String
    public let date: String
    public let firstDay: String
    public let today: String
    public let category: String
    public let nowLabel: String?
}

public struct EntryForm: Encodable, Sendable, Hashable {
    let seed: String
    let at: Int
    public var income = false
    public var amount = ""
    public var merchant = ""
    public var date = ""
    public var categoryId = ""
    public var account = ""
    public var now = ""
}
