import Observation

@MainActor
@Observable
public final class PeriodState {
    public private(set) var period: Period?
    public private(set) var limits: PeriodLimits?
    public private(set) var today = ""
    public private(set) var canStepBack = false
    public private(set) var canStepForward = false

    let logic: PeriodLogic

    public init(logic: PeriodLogic) {
        self.logic = logic
    }

    public var isUpcoming: Bool {
        guard let period else { return false }
        return period.start > today
    }

    public func reset(today: String) async throws {
        let sameDay = today == self.today
        self.today = today
        let limits = try await logic.limits()
        self.limits = limits
        if sameDay, let period {
            try await show(period, within: limits)
        } else {
            try await show(logic.periodOf(period?.kind ?? .month, today), within: limits)
        }
    }

    public func step(_ steps: Int) async throws {
        guard let period, let limits, try await logic.stepAllowed(period, by: steps, within: limits) else { return }
        try await show(logic.shift(period, by: steps), within: limits)
    }

    public func choose(_ kind: PeriodKind) async throws {
        guard let period, let limits else { return }
        let anchor = period.contains(today) ? today : period.start
        try await show(logic.periodOf(kind, anchor), within: limits)
    }

    public func open(_ kind: PeriodKind, on date: String) async throws {
        guard let limits else { return }
        try await show(logic.periodOf(kind, date), within: limits)
    }

    private func show(_ next: Period, within limits: PeriodLimits) async throws {
        let clamped = try await logic.clamp(next, to: limits)
        canStepBack = try await logic.stepAllowed(clamped, by: -1, within: limits)
        canStepForward = try await logic.stepAllowed(clamped, by: 1, within: limits)
        period = clamped
    }
}
