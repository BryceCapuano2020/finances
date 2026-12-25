import Testing
@testable import FinancesKit

@MainActor
struct PeriodStateTests {
    func ready() async throws -> PeriodState {
        try await opened().0
    }

    func opened() async throws -> (PeriodState, SharedLogic) {
        let logic = try Shared.logic()
        _ = try await logic.open(snapshotText(), today: today)
        let state = PeriodState(logic: CorePeriods(logic: logic))
        try await state.reset(today: today)
        return (state, logic)
    }

    @Test func opensOnTheCurrentMonth() async throws {
        let state = try await ready()
        #expect(state.period == Period(kind: .month, start: "2030-01-01", end: "2030-01-31"))
        #expect(state.limits == PeriodLimits(first: "2030-01-01", last: "2030-02-28"))
        #expect(!state.canStepBack)
        #expect(state.canStepForward)
        #expect(!state.isUpcoming)
    }

    @Test func stepsIntoNextMonthAsUpcomingAndStops() async throws {
        let state = try await ready()
        try await state.step(1)
        #expect(state.period?.start == "2030-02-01")
        #expect(state.isUpcoming)
        #expect(!state.canStepForward)
        try await state.step(1)
        #expect(state.period?.start == "2030-02-01")
    }

    @Test func weeksStartOnMonday() async throws {
        let state = try await ready()
        try await state.choose(.week)
        #expect(state.period == Period(kind: .week, start: "2030-01-14", end: "2030-01-20"))
        #expect(state.canStepBack)
    }

    @Test func yearCoversTheWholeYear() async throws {
        let state = try await ready()
        try await state.choose(.year)
        #expect(state.period == Period(kind: .year, start: "2030-01-01", end: "2030-12-31"))
        #expect(!state.canStepBack)
        #expect(!state.canStepForward)
    }

    @Test func choosingAKindOutsideTodayKeepsTheShownStart() async throws {
        let state = try await ready()
        try await state.step(1)
        try await state.choose(.week)
        #expect(state.period?.start == "2030-01-28")
    }

    @Test func opensThePeriodHoldingADateWithinTheLimits() async throws {
        let state = try await ready()
        try await state.open(.month, on: "2030-02-09")
        #expect(state.period?.start == "2030-02-01")
        try await state.open(.month, on: "2031-07-01")
        #expect(state.period?.start == "2030-02-01")
    }

    @Test func newDataKeepsTheShownPeriod() async throws {
        let state = try await ready()
        try await state.step(1)
        try await state.reset(today: today)
        #expect(state.period?.start == "2030-02-01")
    }

    @Test func aNewDayOpensItsPeriod() async throws {
        let (state, logic) = try await opened()
        try await state.step(1)
        _ = try await logic.open(snapshotText(), today: "2030-01-16")
        try await state.reset(today: "2030-01-16")
        #expect(state.period?.start == "2030-01-01")
    }

    @Test func aScreenOnLoadedRowsClampsAndTheSharedChoiceIsKept() async throws {
        let logic = try Shared.logic()
        let cut = #","older":{"before":"2029-12-01","firstDate":"2028-01-01","totals":[],"starts":[]}"#
        _ = try await logic.open(snapshotText(extra: cut), today: today)
        let state = PeriodState(logic: CorePeriods(logic: logic))
        try await state.reset(today: today)
        try await state.open(.month, on: "2029-03-09")
        #expect(state.period?.start == "2029-03-01")
        #expect(state.loaded?.period.start == "2030-01-01")
        #expect(state.loaded?.canStepBack == false)
        try await state.reset(today: today)
        #expect(state.period?.start == "2029-03-01")
        try await state.step(1, loadedOnly: true)
        #expect(state.period?.start == "2030-02-01")
    }
}
