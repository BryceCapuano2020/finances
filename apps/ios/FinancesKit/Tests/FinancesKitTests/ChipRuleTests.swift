import Testing
@testable import FinancesKit

struct ChipRuleTests {
    @Test func moneyInIsPositiveWithAPlus() {
        #expect(ChipRule(cents: 5000, kind: .income) == ChipRule(sign: "+", tone: .positive))
        #expect(ChipRule(cents: 5000, kind: nil) == ChipRule(sign: "+", tone: .positive))
    }

    @Test func chargesAreNeutralWithNoSign() {
        #expect(ChipRule(cents: -5000, kind: .expense) == ChipRule(sign: "", tone: .neutral))
        #expect(ChipRule(cents: -5000, kind: nil) == ChipRule(sign: "", tone: .neutral))
    }

    @Test func transfersAreMutedEitherWay() {
        #expect(ChipRule(cents: 5000, kind: .transfer) == ChipRule(sign: "", tone: .muted))
        #expect(ChipRule(cents: -5000, kind: .transfer) == ChipRule(sign: "", tone: .muted))
    }

    @Test func onlyRealOverspendIsNegative() {
        #expect(ChipRule(cents: -5000, kind: .expense, overspend: true) == ChipRule(sign: "", tone: .negative))
        #expect(ChipRule(cents: 0, kind: .expense, overspend: false).tone == .neutral)
    }

    @Test func zeroHasNoSign() {
        #expect(ChipRule(cents: 0, kind: .income) == ChipRule(sign: "", tone: .neutral))
    }
}
