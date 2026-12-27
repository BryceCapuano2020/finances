import Foundation
import Synchronization
import Testing
@testable import FinancesKit

final class Gate: Sendable {
    private let held = Mutex<CheckedContinuation<Void, Never>?>(nil)

    func wait() async {
        await withCheckedContinuation { continuation in held.withLock { $0 = continuation } }
    }

    func reached() async {
        while held.withLock({ $0 == nil }) { await Task.yield() }
    }

    func open() async {
        await reached()
        held.withLock { $0?.resume(); $0 = nil }
    }
}

final class HeldWriter: ApiWriter {
    let gate = Gate()
    let sent = Mutex<[ApiRequest]>([])
    let failing: Set<Int>
    let reply: String

    init(failing: Set<Int> = [1], reply: String = "") {
        self.failing = failing
        self.reply = reply
    }

    func send(_ request: ApiRequest) async throws -> Data {
        let number = sent.withLock { $0.append(request); return $0.count }
        if number == 1 { await gate.wait() }
        if failing.contains(number) { throw ApiError.status(500) }
        return Data(reply.utf8)
    }
}

final class HeldSnapshots: SnapshotLoading {
    let gate = Gate()
    let fetches = Mutex(0)
    let held: Int
    let text: String

    init(_ text: String = snapshotText(), holding fetch: Int = 1) {
        self.text = text
        held = fetch
    }

    func cached() async -> String? { nil }
    func save(_ text: String) async {}
    func clear() async {}

    func fetch(today: String) async throws -> String {
        if fetches.withLock({ $0 += 1; return $0 }) == held { await gate.wait() }
        return text
    }
}

@MainActor
struct AppStoreRaceTests {
    func settle(_ store: AppStore, until ids: [String]) async {
        while await store.unreviewed() != ids { await Task.yield() }
    }

    @Test func oneFailedEditKeepsALaterOne() async throws {
        let writer = HeldWriter()
        let store = try makeStore(writer: writer)
        await store.load(demo: false)
        let first = Task { try? await store.review("t1", true) }
        await writer.gate.reached()
        let second = Task { try? await store.review("t2", true) }
        await settle(store, until: [])
        #expect(writer.sent.withLock { $0.count } == 1)
        await writer.gate.open()
        await first.value
        await second.value
        #expect(await store.unreviewed() == ["t1"])
        #expect(writer.sent.withLock { $0 } == [patch("t1", true), patch("t2", true)])
        #expect(store.undoable?.label == "Marked reviewed")
    }

    @Test func twoTogglesOfOneRowReachTheServerInOrder() async throws {
        let writer = HeldWriter(failing: [])
        let store = try makeStore(writer: writer)
        await store.load(demo: false)
        let first = Task { try? await store.review("t1", true) }
        await writer.gate.reached()
        let second = Task { try? await store.review("t1", false) }
        while store.revision < 3 { await Task.yield() }
        await writer.gate.open()
        await first.value
        await second.value
        #expect(writer.sent.withLock { $0 } == [patch("t1", true), patch("t1", false)])
        #expect(await store.unreviewed() == ["t2", "t1"])
    }

    @Test(arguments: [true, false])
    func aRefreshThatLandsDuringASaveKeepsTheEdit(saves: Bool) async throws {
        let writer = HeldWriter(failing: saves ? [] : [1])
        let store = try makeStore(writer: writer)
        await store.load(demo: false)
        let edit = Task { try? await store.review("t2", true) }
        await writer.gate.reached()
        await store.load(demo: false)
        #expect(await store.unreviewed() == ["t1"])
        await writer.gate.open()
        await edit.value
        #expect(await store.unreviewed() == (saves ? ["t1"] : ["t2", "t1"]))
    }

    @Test func anOlderResponseNeverTakesBackASavedEdit() async throws {
        let snapshots = HeldSnapshots(holding: 2)
        let store = try makeStore(snapshots: snapshots)
        await store.load(demo: false)
        let refresh = Task { await store.load(demo: false) }
        await snapshots.gate.reached()
        try await store.review("t2", true)
        await snapshots.gate.open()
        await refresh.value
        #expect(await store.unreviewed() == ["t1"])
    }

    @Test func aFailedUndoPutsTheEditBack() async throws {
        let writer = HeldWriter(failing: [2])
        let snapshots = FakeSnapshots()
        let store = try makeStore(snapshots: snapshots, writer: writer)
        await store.load(demo: false)
        let edit = Task { try? await store.review("t2", true) }
        await writer.gate.open()
        await edit.value
        snapshots.fresh.withLock { $0 = .success(snapshotText(reviewed: ["t2"])) }
        await #expect(throws: ApiError.status(500)) { try await store.undo() }
        #expect(await store.unreviewed() == ["t1"])
        #expect(store.undoable == nil)
    }

    @Test func aFailedLiveEditNeverReachesDemo() async throws {
        let writer = HeldWriter()
        let store = try makeStore(writer: writer)
        await store.load(demo: false)
        let edit = Task { try? await store.review("t2", true) }
        await writer.gate.reached()
        await store.load(demo: true)
        let demo = await store.unreviewed()
        await writer.gate.open()
        await edit.value
        #expect(await store.unreviewed() == demo)
        #expect(store.sync == .idle)
    }

    @Test func aLateRefreshNeverReachesDemo() async throws {
        let snapshots = HeldSnapshots()
        let store = try makeStore(snapshots: snapshots)
        let refresh = Task { await store.load(demo: false) }
        await snapshots.gate.reached()
        await store.load(demo: true)
        let demo = await store.unreviewed()
        await snapshots.gate.open()
        await refresh.value
        #expect(await store.unreviewed() == demo)
    }

    @Test func signOutBeatsALateRefresh() async throws {
        let snapshots = HeldSnapshots()
        let store = try makeStore(snapshots: snapshots)
        let refresh = Task { await store.load(demo: false) }
        await snapshots.gate.reached()
        await store.signOut()
        await snapshots.gate.open()
        await refresh.value
        #expect(!store.hasData)
    }

    @Test func leavingDemoDropsDemoRows() async throws {
        let store = try makeStore(snapshots: FakeSnapshots(fresh: .failure(.offline)))
        await store.load(demo: true)
        await store.load(demo: false)
        #expect(!store.hasData)
        #expect(store.sync == .offline)
    }

    @Test func switchingToDemoWhileCachingStaysInDemo() async throws {
        let snapshots = HeldCache()
        let store = try makeStore(snapshots: snapshots)
        await store.load(demo: false)
        snapshots.holding.withLock { $0 = true }
        let edit = Task { try? await store.review("t2", true) }
        await snapshots.gate.reached()
        await store.load(demo: true)
        await snapshots.gate.open()
        await edit.value
        #expect(store.demo)
        #expect(await store.unreviewed().count > 2)
    }

    @Test func aFailedSaveStaysShownWhenARefreshFinishesLater() async throws {
        let snapshots = HeldSnapshots(holding: 2)
        let store = try makeStore(snapshots: snapshots, writer: FakeWriter(failing: ApiError.status(500)))
        await store.load(demo: false)
        let refresh = Task { await store.load(demo: false) }
        await snapshots.gate.reached()
        await #expect(throws: ApiError.status(500)) { try await store.review("t2", true) }
        await snapshots.gate.open()
        await refresh.value
        #expect(store.sync == .failed("The server answered 500"))
        await store.load(demo: false)
        #expect(store.sync == .idle)
    }

    @Test func aSaveThatOutlivesADemoVisitIsReadAgain() async throws {
        let writer = HeldWriter(failing: [])
        let snapshots = FakeSnapshots()
        let store = try makeStore(snapshots: snapshots, writer: writer)
        await store.load(demo: false)
        let edit = Task { try? await store.review("t2", true) }
        await writer.gate.reached()
        await store.load(demo: true)
        await store.load(demo: false)
        snapshots.fresh.withLock { $0 = .success(snapshotText(reviewed: ["t2"])) }
        await writer.gate.open()
        await edit.value
        #expect(await store.unreviewed() == ["t1"])
    }
}

final class HeldCache: SnapshotLoading {
    let gate = Gate()
    let holding = Mutex(false)
    let extra = #","serverJudged":{"groups":[],"unposted":[]}"#

    func cached() async -> String? { nil }
    func clear() async {}
    func fetch(today: String) async throws -> String { snapshotText(extra: extra) }

    func save(_ text: String) async {
        if holding.withLock({ let held = $0; $0 = false; return held }) { await gate.wait() }
    }
}
