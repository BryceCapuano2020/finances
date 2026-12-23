import Foundation
import Observation

@MainActor
@Observable
public final class AppStore {
    public enum Sync: Equatable {
        case idle, syncing, offline, expired, needsCredentials
        case failed(String)
    }

    public struct Undo: Equatable, Sendable {
        public let token: Int
        public let label: String
    }

    public private(set) var revision = 0
    public private(set) var hasData = false
    public private(set) var today = ""
    public private(set) var demo = false
    public private(set) var sync = Sync.syncing
    public private(set) var undoable: Undo?

    public let logic: FinanceLogic
    let credentials: CredentialStore
    let snapshots: SnapshotLoading
    let writer: ApiWriter
    private var loads = 0
    private var session = 0
    private var latest: Int?
    private var writing = 0
    private var failures = 0
    private var failure = Sync.idle
    private var writes: Task<Void, Never>?

    public init(logic: FinanceLogic, credentials: CredentialStore, snapshots: SnapshotLoading, writer: ApiWriter) {
        self.logic = logic
        self.credentials = credentials
        self.snapshots = snapshots
        self.writer = writer
    }

    public func view<View: Decodable & Sendable>(
        _ name: String, _ params: some Encodable & Sendable = NoParams()
    ) async -> View? {
        guard hasData else { return nil }
        return try? await logic.view(name, params)
    }

    public func load(demo: Bool) async {
        await load(demo: demo, unseen: failures)
    }

    private func load(demo: Bool, unseen seen: Int) async {
        loads += 1
        let current = loads
        let switched = demo != self.demo
        self.demo = demo
        sync = .syncing
        if switched { await drop() }
        guard current == loads else { return }
        let result: Sync
        do {
            result = try await demo ? loadDemo(current) : loadLive(current)
        } catch {
            result = Self.sync(for: error)
        }
        if current == loads { sync = result == .idle && failures != seen ? failure : result }
    }

    public func review(_ id: String, _ reviewed: Bool) async throws {
        try await edit("review", ReviewInput(id: id, reviewed: reviewed), offersUndo: true)
    }

    public func undo() async throws {
        guard let undo = undoable else { return }
        try await edit("undo", UndoInput(token: undo.token), offersUndo: false)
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
        loads += 1
        sync = .needsCredentials
        try? credentials.clear()
        await drop()
        await snapshots.clear()
    }

    private func edit(_ name: String, _ input: some Encodable & Sendable, offersUndo: Bool) async throws {
        guard hasData else { return }
        let opened = session
        let live = !demo
        let seen = failures
        undoable = nil
        let pending = try await logic.edit(name, input)
        guard opened == session else { return }
        latest = pending.token
        revision += 1
        if live {
            sync = .syncing
            do {
                try await send(pending.request)
            } catch {
                await logic.revert(pending.token)
                if opened == session {
                    revision += 1
                    failures += 1
                    failure = Self.sync(for: error)
                    sync = failure
                }
                throw error
            }
        }
        await logic.confirm(pending.token)
        guard opened == session else {
            if live, !demo { await load(demo: false) }
            return
        }
        if writing == 0, sync == .syncing { sync = .idle }
        if offersUndo, latest == pending.token { undoable = Undo(token: pending.token, label: pending.label) }
        guard live else { return }
        await cache()
        if pending.reread, opened == session { await load(demo: false, unseen: seen) }
    }

    private func send(_ request: ApiRequest) async throws {
        let earlier = writes
        let writer = writer
        let write = Task {
            await earlier?.value
            _ = try await writer.send(request)
        }
        writes = Task { _ = await write.result }
        writing += 1
        defer { writing -= 1 }
        try await write.value
    }

    private func cache() async {
        let opened = session
        guard let text = try? await logic.savedText(), opened == session else { return }
        await snapshots.save(text)
    }

    private func drop() async {
        session += 1
        hasData = false
        undoable = nil
        revision += 1
        await logic.close()
    }

    private func show() {
        hasData = true
        revision += 1
    }

    private func loadDemo(_ current: Int) async throws -> Sync {
        let demo = try await logic.demo()
        guard current == loads else { return .idle }
        _ = try await logic.open(demo.text, today: demo.today, since: nil)
        guard current == loads else { return .idle }
        today = demo.today
        show()
        return .idle
    }

    private func loadLive(_ current: Int) async throws -> Sync {
        guard try credentials.load() != nil else {
            await drop()
            return .needsCredentials
        }
        let day = try await logic.today(timeZone: TimeZone.current.identifier)
        guard current == loads else { return .idle }
        today = day
        if !hasData, let cached = await snapshots.cached(), current == loads,
           (try? await logic.open(cached, today: day, since: nil)) != nil, current == loads {
            show()
        }
        let mark = try await logic.mark()
        let fresh = try await snapshots.fetch(today: day)
        guard current == loads else { return .idle }
        let replayed = try await logic.open(fresh, today: day, since: mark)
        guard current == loads else { return .idle }
        show()
        if replayed {
            await cache()
        } else {
            await snapshots.save(fresh)
        }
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

private struct ReviewInput: Encodable, Sendable {
    let id: String
    let reviewed: Bool
}

private struct UndoInput: Encodable, Sendable {
    let token: Int
}
