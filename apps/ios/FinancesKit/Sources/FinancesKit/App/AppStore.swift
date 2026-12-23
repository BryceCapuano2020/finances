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

    public init(logic: FinanceLogic, credentials: CredentialStore, snapshots: SnapshotLoading, writer: ApiWriter) {
        self.logic = logic
        self.credentials = credentials
        self.snapshots = snapshots
        self.writer = writer
    }

    public func load(demo: Bool) async {
        self.demo = demo
        undoable = nil
        sync = .syncing
        do {
            sync = try await demo ? loadDemo() : loadLive()
        } catch {
            sync = Self.sync(for: error)
        }
    }

    public func apply(_ edit: Edit) async throws {
        guard let before = snapshot else { return }
        undoable = nil
        snapshot = edit.forward.apply(before)
        do {
            try await send(edit.forward)
            undoable = edit.backward == nil ? nil : edit
        } catch {
            snapshot = before
            sync = Self.sync(for: error)
            throw error
        }
    }

    public func undo() async throws {
        guard let edit = undoable, let backward = edit.backward else { return }
        try await apply(Edit(title: edit.title, forward: backward, backward: nil))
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
        try? credentials.clear()
        await snapshots.clear()
        snapshot = nil
        undoable = nil
    }

    private func send(_ change: Change) async throws {
        guard !demo, let snapshot else { return }
        if let request = change.request {
            sync = .syncing
            _ = try await writer.send(request)
            sync = .idle
        }
        await snapshots.save(snapshot)
    }

    private func loadDemo() async throws -> Sync {
        let demo = try await logic.demo()
        snapshot = demo.snapshot
        today = demo.today
        return .idle
    }

    private func loadLive() async throws -> Sync {
        guard try credentials.load() != nil else {
            snapshot = nil
            return .needsCredentials
        }
        today = try await logic.today(timeZone: TimeZone.current.identifier)
        if let cached = await snapshots.cached() { snapshot = cached }
        snapshot = try await snapshots.refresh(today: today)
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
