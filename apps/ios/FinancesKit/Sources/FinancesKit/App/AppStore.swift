import Foundation
import Observation

@MainActor
@Observable
public final class AppStore {
    public enum Sync: Equatable {
        case idle, syncing, offline, expired, needsCredentials
        case failed(String)
    }

    public private(set) var snapshot: Snapshot?
    public private(set) var today = ""
    public private(set) var demo = false
    public private(set) var sync = Sync.syncing
    public private(set) var undoable: Edit?

    public let logic: FinanceLogic
    let credentials: CredentialStore
    let snapshots: SnapshotLoading
    let writer: ApiWriter
    private var generation = 0

    public init(logic: FinanceLogic, credentials: CredentialStore, snapshots: SnapshotLoading, writer: ApiWriter) {
        self.logic = logic
        self.credentials = credentials
        self.snapshots = snapshots
        self.writer = writer
    }

    public func load(demo: Bool) async {
        generation += 1
        let current = generation
        if demo != self.demo { snapshot = nil }
        self.demo = demo
        undoable = nil
        sync = .syncing
        let result: Sync
        do {
            result = try await demo ? loadDemo(current) : loadLive(current)
        } catch {
            result = Self.sync(for: error)
        }
        if current == generation { sync = result }
    }

    public func apply(_ edit: Edit) async throws {
        try await perform(edit.forward, revert: edit.backward, offering: edit.backward == nil ? nil : edit)
    }

    public func undo() async throws {
        guard let edit = undoable, let backward = edit.backward else { return }
        try await perform(backward, revert: edit.forward, offering: nil)
    }

    public func dismissUndo() {
        undoable = nil
    }

    public func storedCredentials() -> Credentials? {
        try? credentials.load()
    }

    public func save(_ new: Credentials) throws {
        try credentials.save(new)
    }

    public func signOut() async {
        generation += 1
        sync = .needsCredentials
        try? credentials.clear()
        await snapshots.clear()
        snapshot = nil
        undoable = nil
    }

    private func perform(_ change: Change, revert: Change?, offering edit: Edit?) async throws {
        guard let before = snapshot else { return }
        let current = generation
        undoable = nil
        snapshot = change.apply(before)
        do {
            if !demo, let request = change.request {
                sync = .syncing
                _ = try await writer.send(request)
                guard current == generation else { return }
                sync = .idle
            }
            undoable = edit
            await cache()
        } catch {
            guard current == generation else { throw error }
            snapshot = revert.flatMap { revert in snapshot.map(revert.apply) } ?? before
            sync = Self.sync(for: error)
            await cache()
            throw error
        }
    }

    private func cache() async {
        guard !demo, let snapshot else { return }
        await snapshots.save(snapshot)
    }

    private func loadDemo(_ current: Int) async throws -> Sync {
        let demo = try await logic.demo()
        guard current == generation else { return .idle }
        snapshot = demo.snapshot
        today = demo.today
        return .idle
    }

    private func loadLive(_ current: Int) async throws -> Sync {
        guard try credentials.load() != nil else {
            snapshot = nil
            return .needsCredentials
        }
        let day = try await logic.today(timeZone: TimeZone.current.identifier)
        guard current == generation else { return .idle }
        today = day
        let cached = await snapshots.cached()
        guard current == generation else { return .idle }
        if let cached { snapshot = cached }
        let fresh = try await snapshots.refresh(today: day)
        guard current == generation else { return .idle }
        snapshot = fresh
        return .idle
    }

    static func sync(for error: Error) -> Sync {
        switch error {
        case ApiError.expired: .expired
        case ApiError.offline: .offline
        case ApiError.missingCredentials: .needsCredentials
        case ApiError.status(let code): .failed("The server answered \(code)")
        default: .failed(error.localizedDescription)
        }
    }
}
