import Testing
@testable import FinancesKit

struct HistoryRangeTests {
    @Test func startsTwelveMonthsBackOnTheFirst() {
        #expect(historyStart(today: "2030-03-17") == "2029-03-01")
        #expect(historyStart(today: "2030-01-01") == "2029-01-01")
    }
}
