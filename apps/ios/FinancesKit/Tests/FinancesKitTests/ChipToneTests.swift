import Testing
@testable import FinancesKit

struct ChipToneTests {
    @Test func moneyInIsPositiveAndSigned() {
        #expect(ChipTone(cents: 5000, kind: .income) == .positive)
        #expect(ChipTone(cents: 5000, kind: nil) == .positive)
        #expect(ChipTone.positive.style == .signed)
    }

    @Test func chargesAreNeutralWithNoSign() {
        #expect(ChipTone(cents: -5000, kind: .expense) == .neutral)
        #expect(ChipTone(cents: -5000, kind: nil) == .neutral)
        #expect(ChipTone.neutral.style == .dollars)
    }

    @Test func transfersAreMutedAndUnsignedEitherWay() {
        #expect(ChipTone(cents: 5000, kind: .transfer) == .muted)
        #expect(ChipTone(cents: -5000, kind: .transfer) == .muted)
        #expect(ChipTone.muted.style == .dollars)
    }

    @Test func zeroIsNeutral() {
        #expect(ChipTone(cents: 0, kind: .income) == .neutral)
    }
}
