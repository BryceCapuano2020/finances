import Testing
@testable import FinancesKit

struct TodayLabelTests {
    private func corner(day: Int, reference: [Int], projection: [Int] = [], plan: Int? = nil) -> TodayLabel.Corner {
        TodayLabel.corner(
            spent: Array(repeating: 500, count: day + 1), reference: reference, projected: projection,
            plan: plan, bottom: 0, top: 1000, first: 0, last: 30)
    }

    @Test func staysAboveWhenNothingIsThere() {
        #expect(corner(day: 15, reference: Array(repeating: 100, count: 31)) == .topLeading)
    }

    @Test func leavesTheAverageLineAlone() {
        #expect(corner(day: 15, reference: Array(repeating: 540, count: 31)) == .bottomTrailing)
    }

    @Test func leavesThePlanLineAlone() {
        #expect(corner(day: 15, reference: [], plan: 540) == .bottomTrailing)
    }

    @Test func goesBelowOnTheLastDayWhenTheAverageIsAbove() {
        #expect(corner(day: 30, reference: Array(repeating: 540, count: 31)) == .bottomLeading)
    }

    @Test func staysPutWhenEveryCornerIsTaken() {
        let crossing = (0...30).map { $0 % 2 == 0 ? 0 : 1000 }
        #expect(corner(day: 15, reference: crossing) == .topLeading)
    }
}
