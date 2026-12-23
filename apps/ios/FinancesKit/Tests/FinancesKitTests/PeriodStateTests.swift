import Testing
@testable import FinancesKit

@MainActor
struct PeriodStateTests {
    func ready() async throws -> PeriodState {
        let logic = try Stub.logic()
        let demo = try await logic.demo()
        let state = PeriodState(logic: CorePeriods(logic: logic))
        try await state.reset(snapshot: demo.snapshot, today: demo.today)
        return state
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

    @Test func newDataKeepsTheShownPeriod() async throws {
        let logic = try Stub.logic()
        let demo = try await logic.demo()
        let state = try await ready()
        try await state.step(1)
        try await state.reset(snapshot: demo.snapshot, today: demo.today)
        #expect(state.period?.start == "2030-02-01")
    }

    @Test func aNewDayOpensItsPeriod() async throws {
        let logic = try Stub.logic()
        let demo = try await logic.demo()
        let state = try await ready()
        try await state.step(1)
        try await state.reset(snapshot: demo.snapshot, today: "2030-01-16")
        #expect(state.period?.start == "2030-01-01")
    }
}
