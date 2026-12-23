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
    let sent = Mutex(0)

    func send(_ request: ApiRequest) async throws -> Data {
        let first = sent.withLock { $0 += 1; return $0 == 1 }
        guard first else { return Data() }
        await gate.wait()
        throw ApiError.status(500)
    }
}

final class HeldSnapshots: SnapshotLoading {
    let gate = Gate()
    let fresh: Snapshot

    init(_ fresh: Snapshot) { self.fresh = fresh }

    func cached() async -> Snapshot? { nil }
    func save(_ snapshot: Snapshot) async {}
    func clear() async {}

    func refresh(today: String) async throws -> Snapshot {
        await gate.wait()
        return fresh
    }
}

@MainActor
struct AppStoreRaceTests {
    func live() async throws -> Snapshot {
        var snapshot = try await Stub.logic().demo().snapshot
        snapshot.asOf = "2029-12-31"
        return snapshot
    }

    func store(_ snapshots: SnapshotLoading, _ writer: ApiWriter = FakeWriter()) throws -> AppStore {
        AppStore(
            logic: try Stub.logic(), credentials: MemoryCredentialStore(sampleCredentials),
            snapshots: snapshots, writer: writer
        )
    }

    @Test func oneFailedEditKeepsALaterOne() async throws {
        let writer = HeldWriter()
        let store = try store(FakeSnapshots(fresh: .success(try await live())), writer)
        await store.load(demo: false)
        let rows = try #require(store.snapshot?.transactions)
        let first = Task { try? await store.apply(.review(rows[1], reviewed: true)) }
        while writer.sent.withLock({ $0 }) == 0 { await Task.yield() }
        try await store.apply(.review(rows[0], reviewed: false))
        await writer.gate.open()
        await first.value
        #expect(store.snapshot?.transactions[0].reviewed == false)
        #expect(store.snapshot?.transactions[1].reviewed == false)
    }

    @Test func aFailedUndoPutsTheEditBack() async throws {
        let store = try store(FakeSnapshots(fresh: .success(try await live())), FailingSecond())
        await store.load(demo: false)
        let row = try #require(store.snapshot?.transactions[1])
        try await store.apply(.review(row, reviewed: true))
        await #expect(throws: ApiError.status(500)) { try await store.undo() }
        #expect(store.snapshot?.transactions[1].reviewed == true)
        #expect(store.undoable == nil)
    }

    @Test func aFailedLiveEditNeverReachesDemo() async throws {
        let writer = HeldWriter()
        let store = try store(FakeSnapshots(fresh: .success(try await live())), writer)
        await store.load(demo: false)
        let row = try #require(store.snapshot?.transactions[1])
        let edit = Task { try? await store.apply(.review(row, reviewed: true)) }
        while writer.sent.withLock({ $0 }) == 0 { await Task.yield() }
        await store.load(demo: true)
        await writer.gate.open()
        await edit.value
        #expect(store.snapshot?.asOf == "2030-01-15")
        #expect(store.sync == .idle)
    }

    @Test func aLateRefreshNeverReachesDemo() async throws {
        let snapshots = HeldSnapshots(try await live())
        let store = try store(snapshots)
        let refresh = Task { await store.load(demo: false) }
        await snapshots.gate.reached()
        await store.load(demo: true)
        await snapshots.gate.open()
        await refresh.value
        #expect(store.snapshot?.asOf == "2030-01-15")
    }

    @Test func signOutBeatsALateRefresh() async throws {
        let snapshots = HeldSnapshots(try await live())
        let store = try store(snapshots)
        let refresh = Task { await store.load(demo: false) }
        await snapshots.gate.reached()
        await store.signOut()
        await snapshots.gate.open()
        await refresh.value
        #expect(store.snapshot == nil)
    }

    @Test func leavingDemoDropsDemoRows() async throws {
        let store = try store(FakeSnapshots(fresh: .failure(.offline)))
        await store.load(demo: true)
        await store.load(demo: false)
        #expect(store.snapshot == nil)
        #expect(store.sync == .offline)
    }
}

final class FailingSecond: ApiWriter {
    let count = Mutex(0)

    func send(_ request: ApiRequest) async throws -> Data {
        if count.withLock({ $0 += 1; return $0 }) > 1 { throw ApiError.status(500) }
        return Data()
    }
}
