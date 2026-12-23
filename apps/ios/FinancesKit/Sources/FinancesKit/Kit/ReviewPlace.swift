public struct ReviewPlace: Sendable, Equatable {
    public private(set) var cursor: Int?
    public private(set) var after: Int?
    public private(set) var moves = 0

    public init() {}

    public func params(_ visit: [ReviewVisit]?) -> ReviewParams {
        ReviewParams(visit: visit, cursor: cursor, after: after)
    }

    public mutating func acted(at index: Int) {
        after = index
    }

    public mutating func go(to index: Int) {
        cursor = index
        after = nil
        moves += 1
    }

    public mutating func took(_ view: ReviewView, asked: ReviewParams) -> Bool {
        guard asked.cursor == cursor, asked.after == after else { return false }
        cursor = view.cursor
        after = nil
        return true
    }
}
