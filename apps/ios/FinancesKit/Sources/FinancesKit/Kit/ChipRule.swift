public enum ChipTone: Sendable, Equatable {
    case positive, neutral, muted, negative
}

public struct ChipRule: Sendable, Equatable {
    public let sign: String
    public let tone: ChipTone

    public init(sign: String, tone: ChipTone) {
        self.sign = sign
        self.tone = tone
    }

    public init(cents: Cents, kind: CategoryKind?, overspend: Bool = false) {
        if kind == .transfer {
            self.init(sign: "", tone: .muted)
        } else if overspend {
            self.init(sign: "", tone: .negative)
        } else if cents > 0 {
            self.init(sign: "+", tone: .positive)
        } else {
            self.init(sign: "", tone: .neutral)
        }
    }
}
