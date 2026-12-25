import Observation

public struct ShownPeriod: Sendable, Equatable {
    public var period: Period
    public var canStepBack: Bool
    public var canStepForward: Bool
}

@MainActor
@Observable
public final class PeriodState {
    public private(set) var history: ShownPeriod?
    public private(set) var loaded: ShownPeriod?
    public private(set) var limits: PeriodLimits?
    public private(set) var today = ""
    private var loadedLimits: PeriodLimits?
    private var chosen: Period?

    let logic: PeriodLogic

    public init(logic: PeriodLogic) {
        self.logic = logic
    }

    public var period: Period? { history?.period }
    public var canStepBack: Bool { history?.canStepBack ?? false }
    public var canStepForward: Bool { history?.canStepForward ?? false }

    public func shown(loadedOnly: Bool) -> ShownPeriod? {
        loadedOnly ? loaded : history
    }

    public var isUpcoming: Bool {
        period.map { $0.start > today } ?? false
    }

    public func reset(today: String) async throws {
        let sameDay = today == self.today
        self.today = today
        limits = try await logic.limits(history: true)
        loadedLimits = try await logic.limits(history: false)
        if sameDay, let chosen {
            try await show(chosen)
        } else {
            try await show(logic.periodOf(chosen?.kind ?? .month, today))
        }
    }

    public func step(_ steps: Int, loadedOnly: Bool = false) async throws {
        guard let period = shown(loadedOnly: loadedOnly)?.period, let limits = loadedOnly ? loadedLimits : limits,
              try await logic.stepAllowed(period, by: steps, within: limits)
        else { return }
        try await show(logic.shift(period, by: steps))
    }

    public func choose(_ kind: PeriodKind) async throws {
        guard let period else { return }
        let anchor = period.contains(today) ? today : period.start
        try await show(logic.periodOf(kind, anchor))
    }

    public func open(_ kind: PeriodKind, on date: String) async throws {
        guard chosen != nil else { return }
        try await show(logic.periodOf(kind, date))
    }

    private func show(_ next: Period) async throws {
        guard let limits, let loadedLimits else { return }
        let full = try await clamped(next, to: limits)
        let short = try await clamped(next, to: loadedLimits)
        chosen = next
        history = full
        loaded = short
    }

    private func clamped(_ next: Period, to limits: PeriodLimits) async throws -> ShownPeriod {
        let period = try await logic.clamp(next, to: limits)
        return ShownPeriod(
            period: period,
            canStepBack: try await logic.stepAllowed(period, by: -1, within: limits),
            canStepForward: try await logic.stepAllowed(period, by: 1, within: limits))
    }
}
