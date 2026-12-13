public struct RoomFigures: Codable, Sendable, Equatable {
    public struct Spending: Codable, Sendable, Equatable {
        public var spentCents: Cents
        public var heat: [Int]
    }

    public struct Review: Codable, Sendable, Equatable {
        public var count: Int
        public var doneFraction: Double
    }

    public struct Plan: Codable, Sendable, Equatable {
        public var flexLeftCents: Cents
        public var usedFraction: Double
    }

    public struct Wealth: Codable, Sendable, Equatable {
        public var netWorthCents: Cents
    }

    public var spending: Spending
    public var review: Review
    public var plan: Plan
    public var wealth: Wealth
}
