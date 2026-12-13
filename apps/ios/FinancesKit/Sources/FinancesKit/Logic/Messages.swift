struct NoInput: Codable {}

struct VersionOutput: Codable {
    var version: String
}

struct TodayInput: Codable {
    var timeZone: String
}

struct TodayOutput: Codable {
    var today: String
}

struct RoomsInput: Codable {
    var snapshot: Snapshot
    var today: String
}

struct FormatInput: Codable {
    var cents: Cents
    var style: MoneyStyle
}

struct FormatOutput: Codable {
    var text: String
}

struct ErrorOutput: Decodable {
    var error: String
}
