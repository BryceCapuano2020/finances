public enum NumberOrText: Codable, Sendable, Equatable {
    case number(Int)
    case text(String)

    public init(from decoder: Decoder) throws {
        let container = try decoder.singleValueContainer()
        if let number = try? container.decode(Int.self) {
            self = .number(number)
        } else {
            self = .text(try container.decode(String.self))
        }
    }

    public func encode(to encoder: Encoder) throws {
        var container = encoder.singleValueContainer()
        switch self {
        case .number(let number): try container.encode(number)
        case .text(let text): try container.encode(text)
        }
    }
}

public struct ScheduleCadence: Codable, Sendable, Equatable {
    public var every: String
    public var interval: Int?
    public var day: NumberOrText?
    public var days: [NumberOrText]?
}

public struct DismissedEdit: Codable, Sendable, Equatable {
    public var reason: String
    public var value: NumberOrText
}

public struct ScheduleEntry: Codable, Sendable, Equatable {
    public var id: String
    public var kind: String
    public var name: String
    public var payees: [String]
    @Nullable public var categoryId: String?
    @Nullable public var accountId: String?
    public var amountCents: Cents
    public var amountVaries: Bool
    @Nullable public var amountFrom: String?
    public var cadence: ScheduleCadence
    public var anchor: String
    @Nullable public var endsOn: String?
    public var state: String
    @Nullable public var strength: String?
    public var dismissedEdits: [DismissedEdit]
}
