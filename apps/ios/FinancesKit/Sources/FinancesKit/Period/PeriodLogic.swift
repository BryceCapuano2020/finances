public protocol PeriodLogic: Sendable {
    func periodOf(_ kind: PeriodKind, _ date: String) async throws -> Period
    func shift(_ period: Period, by steps: Int) async throws -> Period
    func limits(history: Bool) async throws -> PeriodLimits
    func clamp(_ period: Period, to limits: PeriodLimits) async throws -> Period
    func stepAllowed(_ period: Period, by steps: Int, within limits: PeriodLimits) async throws -> Bool
}

private struct LimitParams: Encodable, Sendable {
    let history: Bool
}

public struct CorePeriods: PeriodLogic {
    let logic: SharedLogic

    public init(logic: SharedLogic) {
        self.logic = logic
    }

    public func periodOf(_ kind: PeriodKind, _ date: String) async throws -> Period {
        try await logic.core("periodOf", CoreArgs(kind, date))
    }

    public func shift(_ period: Period, by steps: Int) async throws -> Period {
        try await logic.core("shiftPeriod", CoreArgs(period, steps))
    }

    public func limits(history: Bool) async throws -> PeriodLimits {
        try await logic.view("periodLimits", LimitParams(history: history))
    }

    public func clamp(_ period: Period, to limits: PeriodLimits) async throws -> Period {
        try await logic.core("clampPeriod", CoreArgs(period, limits))
    }

    public func stepAllowed(_ period: Period, by steps: Int, within limits: PeriodLimits) async throws -> Bool {
        try await logic.core("stepAllowed", CoreArgs(period, steps, limits))
    }
}
