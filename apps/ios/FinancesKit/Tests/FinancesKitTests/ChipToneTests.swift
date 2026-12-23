import Testing
@testable import FinancesKit

struct ChipToneTests {
    @Test func moneyInIsPositive() {
        #expect(ChipTone(cents: 5000, kind: .income) == .positive)
        #expect(ChipTone(cents: 5000, kind: nil) == .positive)
    }

    @Test func chargesAreNeutral() {
        #expect(ChipTone(cents: -5000, kind: .expense) == .neutral)
        #expect(ChipTone(cents: -5000, kind: nil) == .neutral)
    }

    @Test func transfersAreMutedEitherWay() {
        #expect(ChipTone(cents: 5000, kind: .transfer) == .muted)
        #expect(ChipTone(cents: -5000, kind: .transfer) == .muted)
    }

    @Test func zeroIsNeutral() {
        #expect(ChipTone(cents: 0, kind: .income) == .neutral)
    }
}
