public enum PeriodKind: String, Codable, Sendable, CaseIterable {
    case day, week, month, year
}

public struct Period: Codable, Sendable, Hashable {
    public var kind: PeriodKind
    public var start: String
    public var end: String

    public init(kind: PeriodKind, start: String, end: String) {
        self.kind = kind
        self.start = start
        self.end = end
    }

    public func contains(_ date: String) -> Bool {
        date >= start && date <= end
    }
}

public struct PeriodLimits: Codable, Sendable, Equatable {
    public var first: String
    public var last: String
}
