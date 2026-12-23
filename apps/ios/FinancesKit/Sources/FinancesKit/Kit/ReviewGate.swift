public struct ReviewGate {
    public static let settle = Duration.milliseconds(300)

    private var shown: String?
    private var shownAt: ContinuousClock.Instant?
    private var busy = false

    public init() {}

    public mutating func show(_ card: String?, at now: ContinuousClock.Instant = .now) {
        guard card != shown else { return }
        shown = card
        shownAt = now
        busy = false
    }

    public mutating func begin(_ card: String, at now: ContinuousClock.Instant = .now) -> Bool {
        guard !busy, card == shown, let shownAt, now - shownAt >= Self.settle else { return false }
        busy = true
        return true
    }

    public mutating func end() {
        busy = false
    }
}
