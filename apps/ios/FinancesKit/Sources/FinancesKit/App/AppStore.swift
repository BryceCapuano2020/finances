import Foundation
import Observation

@MainActor
@Observable
public final class AppStore {
    public enum Sync: Equatable {
        case idle, syncing, offline, expired, needsCredentials
        case failed(String)
    }

    public struct Undone: Equatable, Sendable {
        public let token: Int
        public let row: String?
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
    public private(set) var undone: Undone?
    public private(set) var notice: String?
    public private(set) var signedIn: Bool
    private var signIns = 0

    public let logic: FinanceLogic
    let credentials: CredentialStore
    let snapshots: SnapshotLoading
    let writer: ApiWriter
    private var loads = 0
    private(set) var session = 0
    private var latest: Int?
    private var held: PendingEdit?
    private var writing = 0
    private var failures = 0
    private var failure = Sync.idle
    private(set) var writes: Task<Void, Never>?
    private var loadingOlder = false
    private var longerAt: Int?
    private var longerFrom = ""
    private var historyReader: Int?
    private(set) var readAt: ContinuousClock.Instant?

    public init(
        logic: FinanceLogic, credentials: CredentialStore, snapshots: SnapshotLoading, writer: ApiWriter,
        exports: ExportFolder = ExportFolder()
    ) {
        exports.clear()
        signedIn = (try? credentials.load()) != nil
        self.logic = logic
        self.credentials = credentials
        self.snapshots = snapshots
        self.writer = writer
    }

    public func view<View: Decodable & Sendable>(
        _ name: String, _ params: some Encodable & Sendable = NoParams()
    ) async -> View? {
        await read(name, params)?.value
    }

    public func read<View: Decodable & Sendable>(
        _ name: String, _ params: some Encodable & Sendable = NoParams()
    ) async -> Read<View>? {
        guard hasData, let read: Read<View> = try? await logic.view(name, params) else { return nil }
        if read.history == .loading || read.history == .stale { Task { await loadHistory() } }
        return read
    }

    public func load(demo: Bool) async {
        await load(demo: demo, unseen: failures)
    }

    private func load(demo: Bool, unseen seen: Int) async {
        loads += 1
        let current = loads
        let switched = demo != self.demo
        if switched { flush() }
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

    public func returned(at now: ContinuousClock.Instant = .now) async {
        let fresh = readAt.map { now - $0 < .seconds(300) } ?? false
        guard !demo, sync != .syncing, sync != .idle || !fresh else { return }
        await load(demo: false)
    }

    public func review(_ id: String, _ reviewed: Bool) async throws {
        try await edit("review", ReviewInput(id: id, reviewed: reviewed))
    }

    public typealias Applied = @MainActor (Int) -> Void

    public func patch(_ ids: [String], _ set: RowPatch, verb: String? = nil, applied: Applied? = nil) async throws {
        try await edit("patch", PatchInput(ids: ids, set: set, verb: verb), applied: applied)
    }

    public func setTags(_ id: String, _ tagIds: [String]) async throws {
        try await edit("tags", TagsInput(id: id, tagIds: tagIds))
    }

    public func patchRows(_ ids: [String], _ set: RowPatch) async throws {
        try await edit("patchRows", PatchRowsInput(ids: ids, set: set))
    }

    public func tagRows(_ ids: [String], _ tagId: String) async throws {
        try await edit("tagRows", TagRowsInput(ids: ids, tagId: tagId))
    }

    public func createTag(_ name: String) async throws -> String? {
        guard let made = try await edit("addTag", TagInput(name: name), offersUndo: false) else { return nil }
        let reply = made.replies.first.flatMap { try? JSONDecoder().decode(Reply.self, from: Data($0.utf8)) }
        return reply?.id ?? made.id
    }

    public func split(_ id: String, _ lines: [SplitLineSave]) async throws {
        try await edit("split", SplitInput(id: id, lines: lines))
    }

    public func addBill(_ id: String) async throws {
        try await edit("addBill", IdParams(id))
    }

    public func setRecurring(_ id: String, _ on: Bool) async throws {
        try await edit("recurring", RecurringInput(id: id, on: on))
    }

    public func link(_ id: String, chargeId: String?) async throws {
        await writes?.value
        try await edit("link", LinkInput(id: id, chargeId: chargeId))
    }

    public func payback(_ id: String, chargeId: String, paybackId: String, applied: Applied? = nil) async throws {
        try await edit("payback", PaybackInput(id: id, chargeId: chargeId, paybackId: paybackId), applied: applied)
    }

    public func rule(_ id: String, visit: [ReviewVisit], applied: Applied? = nil) async throws {
        try await edit("rule", RuleInput(id: id, visit: visit), applied: applied)
    }

    public func setPreferences(_ set: PreferencePatch) async throws {
        try await edit("preferences", PreferencesInput(set: set), offersUndo: false)
    }

    public func sample() async throws {
        guard demo else { return }
        try await edit("sample", NoParams(), offersUndo: false)
    }

    public func undo() async throws {
        guard let token = undoable?.token else { return }
        try await undo(token: token)
    }

    public func delete(_ id: String) async throws {
        try await edit("delete", IdParams(id), holds: true)
    }

    @discardableResult
    public func flush() -> Task<Void, Never>? {
        guard let pending = held else { return nil }
        held = nil
        if undoable?.token == pending.token { undoable = nil }
        let write = demo ? nil : enqueue(pending)
        return Task { _ = try? await deliver(pending, write, undoing: nil) }
    }

    public func undo(token: Int) async throws {
        if undoable?.token == token { undoable = nil }
        if let pending = held, pending.token == token {
            held = nil
            await logic.revert(token)
            undone = Undone(token: token, row: pending.row)
            revision += 1
            return
        }
        await writes?.value
        try await edit("undo", UndoInput(token: token), offersUndo: false, undoing: token)
    }

    public func loadOlder(_ query: TransactionsQuery) async throws -> Bool? {
        guard !loadingOlder else { return nil }
        guard hasData, !demo else { return false }
        loadingOlder = true
        defer { loadingOlder = false }
        let opened = session
        let params = TransactionsParams(query: query)
        guard let request = try await logic.olderRequest(params).request, opened == session else { return false }
        let data = try await writer.send(ApiRequest(method: request.method, path: request.path, body: nil))
        guard opened == session else { return false }
        try await logic.addOlder(params, String(decoding: data, as: UTF8.self))
        revision += 1
        return true
    }

    public func loadLonger(from: String) async {
        guard hasData, !demo, longerAt != revision || from < longerFrom else { return }
        let opened = session
        await writes?.value
        guard opened == session, longerAt != revision || from < longerFrom else { return }
        let asked = revision
        longerAt = asked
        longerFrom = from
        let request = ApiRequest(method: .get, path: "api/snapshot?from=\(from)&to=\(today)", body: nil)
        let data = try? await writer.send(request)
        guard opened == session, asked == revision, from == longerFrom else { return }
        let text = data.map { String(decoding: $0, as: UTF8.self) } ?? ""
        do {
            try await logic.putLonger(text)
        } catch {
            guard (try? await logic.putLonger("")) != nil else { return }
        }
        revision += 1
        longerAt = revision
    }

    public func loadHistory(retry: Bool = false) async {
        guard hasData, !demo, historyReader != session else { return }
        let opened = session
        historyReader = opened
        defer { if historyReader == opened { historyReader = nil } }
        await writes?.value
        guard opened == session, let request = try? await logic.historyRequest(retry: retry).request else { return }
        if retry { revision += 1 }
        let data = try? await writer.send(ApiRequest(method: request.method, path: request.path, body: nil))
        guard opened == session else { return }
        do {
            try await logic.putHistory(data.map { String(decoding: $0, as: UTF8.self) } ?? "")
        } catch {
            guard (try? await logic.putHistory("")) != nil else { return }
        }
        revision += 1
    }

    public func loadLists() async {
        guard hasData, !demo else { return }
        let opened = session
        let edited = latest
        for (name, path) in [("savedFilters", "api/saved-filters"), ("insights", "api/insights")] {
            guard let data = try? await writer.send(ApiRequest(method: .get, path: path, body: nil)),
                  opened == session, edited == latest, writing == 0,
                  (try? await logic.put(name, String(decoding: data, as: UTF8.self))) != nil
            else { continue }
            revision += 1
        }
    }

    public func saveFilter(_ name: String, _ query: TransactionsQuery) async throws {
        try await edit("saveFilter", SaveFilterInput(name: name, query: query))
    }

    public func deleteFilter(_ id: String) async throws {
        await writes?.value
        try await edit("deleteFilter", IdParams(id))
    }

    public func dismissInsight(_ key: String) async throws {
        try await edit("dismissInsight", KeyInput(key: key), holds: true)
    }

    public func apply(_ name: String, _ input: some Encodable & Sendable, applied: Applied? = nil) async throws {
        try await edit(name, input, applied: applied)
    }

    public func tell(_ words: String) {
        notice = words
    }

    public func dismissNotice(_ shown: String) {
        guard notice == shown else { return }
        notice = nil
    }

    public func dismissUndo() {
        undoable = nil
        flush()
    }

    public func dismissUndo(token: Int) {
        guard undoable?.token == token else { return }
        dismissUndo()
    }

    public func storedCredentials() -> Credentials? {
        try? credentials.load()
    }

    public func save(_ new: Credentials) throws {
        try credentials.save(new)
        signedIn = true
    }

    public func signIn(_ new: Credentials, accepted: () -> Void = {}) async -> String? {
        signIns += 1
        let attempt = signIns
        do {
            guard let keys = writer as? KeyChecking else { throw ApiError.offline }
            try await keys.check(new)
        } catch ApiError.expired {
            return "Wrong key"
        } catch ApiError.status(let code) {
            return "The server answered \(code)"
        } catch {
            return "Cannot reach the server"
        }
        guard attempt == signIns else { return nil }
        flush()
        await writes?.value
        guard attempt == signIns else { return nil }
        let moved = storedCredentials().map { $0.baseURL != new.baseURL } ?? false
        do { try save(new) } catch { return error.localizedDescription }
        if moved {
            await drop()
            await snapshots.clear()
        }
        accepted()
        await load(demo: false)
        return nil
    }

    public func show(demo: Bool) async {
        guard demo != self.demo || loads == 0 || (!hasData && sync != .syncing) else { return }
        await load(demo: demo)
    }

    public func signOut() async {
        signIns += 1
        flush()
        await writes?.value
        loads += 1
        sync = .needsCredentials
        try? credentials.clear()
        signedIn = false
        await drop()
        await snapshots.clear()
    }

    @discardableResult
    func edit(
        _ name: String, _ input: some Encodable & Sendable, offersUndo: Bool = true, undoing: Int? = nil,
        holds: Bool = false, offersUndoOnceSaved: Bool = false, applied: Applied? = nil
    ) async throws -> Made? {
        guard hasData else { return nil }
        flush()
        let opened = session
        let live = !demo
        let pending = try await logic.edit(name, input)
        guard opened == session else { return nil }
        latest = pending.token
        notice = nil
        if let undoing { undone = Undone(token: undoing, row: pending.row) }
        let offer = offersUndo ? pending.label.map { Undo(token: pending.token, label: $0) } : nil
        if pending.label != nil || !pending.requests.isEmpty {
            undoable = offersUndoOnceSaved ? nil : offer
        }
        if pending.label != nil { applied?(pending.token) }
        revision += 1
        if holds {
            flush()
            held = pending
            return nil
        }
        let write = live && !pending.requests.isEmpty ? enqueue(pending) : nil
        let made = try await deliver(pending, write, undoing: undoing)
        if offersUndoOnceSaved, opened == session, latest == pending.token { undoable = offer }
        return made
    }

    private func deliver(
        _ pending: PendingEdit, _ write: Task<[String], any Error>?, undoing: Int?
    ) async throws -> Made {
        let opened = session
        let seen = failures
        var replies: [String] = []
        if let write {
            sync = .syncing
            writing += 1
            do {
                defer { writing -= 1 }
                replies = try await write.value
            } catch {
                if opened == session {
                    revision += 1
                    if undoable?.token == pending.token { undoable = nil }
                    failures += 1
                    failure = Self.sync(for: error)
                    sync = failure
                    await load(demo: false, unseen: seen)
                }
                throw error
            }
        } else {
            await logic.confirm(pending.token, [])
            revision += 1
        }
        let made = Made(token: pending.token, id: pending.id, replies: replies)
        guard opened == session else {
            if write != nil, !demo { await load(demo: false) }
            return made
        }
        if writing == 0, sync == .syncing { sync = .idle }
        if !replies.isEmpty { revision += 1 }
        if undoing != nil { notice = Self.skippedNote(replies) }
        guard write != nil else { return made }
        await cache()
        let refused = undoing != nil && notice != nil
        if pending.reread || refused, opened == session { await load(demo: false, unseen: seen) }
        return made
    }

    private func enqueue(_ pending: PendingEdit) -> Task<[String], any Error> {
        let earlier = writes
        let writer = writer
        let logic = logic
        let write = Task {
            await earlier?.value
            do {
                var replies: [String] = []
                for request in pending.requests {
                    do {
                        replies.append(String(decoding: try await writer.accept(request.filled(from: replies)), as: UTF8.self))
                    } catch where request.path.hasPrefix("api/insights/") && Self.isMissing(error) {
                        replies.append("")
                    }
                }
                if let label = await logic.confirm(pending.token, replies), undoable?.token == pending.token {
                    undoable = Undo(token: pending.token, label: label)
                }
                return replies
            } catch {
                await logic.revert(pending.token)
                throw error
            }
        }
        writes = Task { _ = await write.result }
        return write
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
        undone = nil
        notice = nil
        held = nil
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
        try await rereadOlder(current)
        readAt = .now
        return .idle
    }

    private func rereadOlder(_ current: Int) async throws {
        guard !loadingOlder else { return }
        loadingOlder = true
        defer { loadingOlder = false }
        var step = try await logic.rereadStart()
        guard step.request != nil else { return }
        while let request = step.request {
            let data = try await writer.send(ApiRequest(method: request.method, path: request.path, body: nil))
            guard current == loads else { return }
            step = try await logic.rereadAdd(String(decoding: data, as: UTF8.self))
        }
        revision += 1
    }

    nonisolated static func isMissing(_ error: Error) -> Bool {
        (error as? ApiRefusal)?.status == 404 || error as? ApiError == .status(404)
    }

    static func changedNothing(_ reply: String) -> Bool {
        (try? JSONDecoder().decode(Reply.self, from: Data(reply.utf8)))?.changeId == nil
    }

    static func sync(for error: Error) -> Sync {
        switch error {
        case let refusal as ApiRefusal: .failed(refusal.words)
        case ApiError.expired: .expired
        case ApiError.offline: .offline
        case ApiError.missingCredentials: .needsCredentials
        case ApiError.status(let code): .failed("The server answered \(code)")
        default: .failed(error.localizedDescription)
        }
    }
}

struct Made {
    let token: Int
    let id: String?
    let replies: [String]
}

private struct Reply: Decodable {
    let id: String?
    let changeId: String?
}

private struct ReviewInput: Encodable, Sendable {
    let id: String
    let reviewed: Bool
}

private struct PatchInput: Encodable, Sendable {
    let ids: [String]
    let set: RowPatch
    let verb: String?
}

private struct PreferencesInput: Encodable, Sendable {
    let set: PreferencePatch
}

private struct TagsInput: Encodable, Sendable {
    let id: String
    let tagIds: [String]
}

private struct TagInput: Encodable, Sendable {
    let name: String
}

private struct PatchRowsInput: Encodable, Sendable {
    let ids: [String]
    let set: RowPatch
}

private struct TagRowsInput: Encodable, Sendable {
    let ids: [String]
    let tagId: String
}

private struct PaybackInput: Encodable, Sendable {
    let id: String
    let chargeId: String
    let paybackId: String
}

private struct SaveFilterInput: Encodable, Sendable {
    let name: String
    let query: TransactionsQuery
}

private struct KeyInput: Encodable, Sendable {
    let key: String
}

private struct SplitInput: Encodable, Sendable {
    let id: String
    let lines: [SplitLineSave]
}

private struct RecurringInput: Encodable, Sendable {
    let id: String
    let on: Bool
}

private struct LinkInput: Encodable, Sendable {
    let id: String
    let chargeId: String?
}

private struct RuleInput: Encodable, Sendable {
    let id: String
    let visit: [ReviewVisit]
}

private struct UndoInput: Encodable, Sendable {
    let token: Int
}
