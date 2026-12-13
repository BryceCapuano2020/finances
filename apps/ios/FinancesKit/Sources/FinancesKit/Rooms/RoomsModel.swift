import Foundation
import Observation

public struct RoomRow: Identifiable, Equatable, Sendable {
    public let label: String
    public let value: String
    public var id: String { label }
}

@MainActor
@Observable
public final class RoomsModel {
    public enum Status: Equatable {
        case loading, ready, needsCredentials, expired
        case failed(String)
    }

    public private(set) var rows: [RoomRow] = []
    public private(set) var status = Status.loading

    let logic: FinanceLogic
    let credentials: CredentialStore
    let snapshots: SnapshotLoading

    public init(logic: FinanceLogic, credentials: CredentialStore, snapshots: SnapshotLoading) {
        self.logic = logic
        self.credentials = credentials
        self.snapshots = snapshots
    }

    public func load(demo: Bool) async {
        status = .loading
        do {
            status = try await demo ? loadDemo() : loadLive()
        } catch ApiError.expired {
            status = .expired
        } catch {
            status = .failed(String(describing: error))
        }
    }

    public func storedCredentials() -> Credentials? {
        try? credentials.load()
    }

    public func save(_ new: Credentials) throws {
        try credentials.save(new)
    }

    public func signOut() async {
        try? credentials.clear()
        await snapshots.clear()
        rows = []
    }

    private func loadDemo() async throws -> Status {
        let demo = try await logic.demo()
        try await show(demo.snapshot, today: demo.today)
        return .ready
    }

    private func loadLive() async throws -> Status {
        guard try credentials.load() != nil else {
            rows = []
            return .needsCredentials
        }
        let today = try await logic.today(timeZone: TimeZone.current.identifier)
        if let cached = await snapshots.cached() {
            try await show(cached, today: today)
        }
        try await show(try await snapshots.refresh(today: today), today: today)
        return .ready
    }

    private func show(_ snapshot: Snapshot, today: String) async throws {
        let figures = try await logic.rooms(snapshot: snapshot, today: today)
        rows = [
            RoomRow(label: "Spending", value: try await logic.format(cents: figures.spending.spentCents, style: .dollars)),
            RoomRow(label: "Review", value: String(figures.review.count)),
            RoomRow(label: "Plan", value: try await logic.format(cents: figures.plan.flexLeftCents, style: .dollars)),
            RoomRow(label: "Wealth", value: try await logic.format(cents: figures.wealth.netWorthCents, style: .dollars)),
        ]
    }
}
