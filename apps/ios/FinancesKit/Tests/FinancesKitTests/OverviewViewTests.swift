import Testing
@testable import FinancesKit

struct OverviewViewTests {
    private func shown(_ kind: PeriodKind, set: PreferencePatch? = nil, day: String? = nil) async throws -> OverviewView {
        let logic = try Shared.logic()
        let demo = try await logic.demo()
        _ = try await logic.open(demo.text, today: demo.today)
        if let set { _ = try await logic.edit("preferences", ["set": set]) }
        let period = try await CorePeriods(logic: logic).periodOf(kind, demo.today)
        return try await logic.view("overview", OverviewParams(period: period, day: day))
    }

    @Test(arguments: PeriodKind.allCases) func decodesEveryPeriodKind(kind: PeriodKind) async throws {
        let view = try await shown(kind)
        #expect(view.period.kind == kind)
        #expect((view.calendar == nil) == (kind == .year))
    }

    @Test func showsTheSavedCompareAndChartAndTheAskedDay() async throws {
        let view = try await shown(.month, set: PreferencePatch(spendingChart: "difference", compareTo: "previous"), day: "2026-12-07")
        #expect(view.customize.compare.first { $0.selected }?.value == "previous")
        #expect(view.chart.mode == "difference")
        #expect(view.calendar?.days.first?.date == "2026-12-07")
    }
}
