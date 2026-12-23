import FinancesKit

struct ScreenKey: Equatable {
    let snapshot: Snapshot?
    let period: Period?

    init(_ snapshot: Snapshot?, _ period: Period? = nil) {
        self.snapshot = snapshot
        self.period = period
    }
}
