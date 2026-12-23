public enum ChipTone: Sendable, Equatable {
    case positive, neutral, muted, negative

    public init(cents: Cents, kind: CategoryKind?, overspend: Bool = false) {
        if kind == .transfer {
            self = .muted
        } else if overspend {
            self = .negative
        } else if cents > 0 {
            self = .positive
        } else {
            self = .neutral
        }
    }

    public var style: MoneyStyle {
        self == .positive ? .signed : .dollars
    }
}
