import Foundation
import Synchronization
import Testing
@testable import FinancesKit

final class FakeSnapshots: SnapshotLoading {
    let stored: Snapshot?
    let fresh: Result<Snapshot, ApiError>
    let days = Mutex<[String]>([])
    let saved = Mutex<[Snapshot]>([])
    let cleared = Mutex(false)

    init(cached: Snapshot? = nil, fresh: Result<Snapshot, ApiError>) {
        stored = cached
        self.fresh = fresh
    }

    func cached() async -> Snapshot? { stored }
    func save(_ snapshot: Snapshot) async { saved.withLock { $0.append(snapshot) } }
    func clear() async { cleared.withLock { $0 = true } }

    func refresh(today: String) async throws -> Snapshot {
        days.withLock { $0.append(today) }
        return try fresh.get()
    }
}

final class FakeWriter: ApiWriter {
    let sent = Mutex<[ApiRequest]>([])
    let failure: Error?

    init(failing failure: Error? = nil) { self.failure = failure }

    func send(_ request: ApiRequest) async throws -> Data {
        sent.withLock { $0.append(request) }
        if let failure { throw failure }
        return Data()
    }
}

@MainActor
struct AppStoreTests {
    func store(
        credentials: Credentials? = sampleCredentials,
        snapshots: FakeSnapshots,
        writer: FakeWriter = FakeWriter()
    ) throws -> AppStore {
        AppStore(
            logic: try Stub.logic(),
            credentials: MemoryCredentialStore(credentials),
            snapshots: snapshots,
            writer: writer
        )
    }

    func demoSnapshot() async throws -> Snapshot { try await Stub.logic().demo().snapshot }

    @Test func demoLoadsWithoutNetwork() async throws {
        let snapshots = FakeSnapshots(fresh: .failure(.missingCredentials))
        let store = try store(credentials: nil, snapshots: snapshots)
        await store.load(demo: true)
        #expect(store.snapshot?.asOf == "2030-01-15")
        #expect(store.today == "2030-01-15")
        #expect(store.sync == .idle)
        #expect(snapshots.days.withLock { $0.isEmpty })
    }

    @Test func asksForCredentialsWhenThereAreNone() async throws {
        let store = try store(credentials: nil, snapshots: FakeSnapshots(fresh: .failure(.missingCredentials)))
        await store.load(demo: false)
        #expect(store.snapshot == nil)
        #expect(store.sync == .needsCredentials)
    }

    @Test func keepsTheCachedSnapshotWhenAccessExpires() async throws {
        let demo = try await demoSnapshot()
        let store = try store(snapshots: FakeSnapshots(cached: demo, fresh: .failure(.expired)))
        await store.load(demo: false)
        #expect(store.snapshot == demo)
        #expect(store.sync == .expired)
    }

    @Test func reportsOfflineAndKeepsTheCache() async throws {
        let demo = try await demoSnapshot()
        let store = try store(snapshots: FakeSnapshots(cached: demo, fresh: .failure(.offline)))
        await store.load(demo: false)
        #expect(store.snapshot == demo)
        #expect(store.sync == .offline)
    }

    @Test func editAppliesSendsCachesAndOffersUndo() async throws {
        let demo = try await demoSnapshot()
        let snapshots = FakeSnapshots(fresh: .success(demo))
        let writer = FakeWriter()
        let store = try store(snapshots: snapshots, writer: writer)
        await store.load(demo: false)
        let edit = Edit.review(demo.transactions[1], reviewed: true)
        try await store.apply(edit)
        #expect(store.snapshot?.transactions[1].reviewed == true)
        #expect(writer.sent.withLock { $0 } == [.patch("api/transactions/t2", ["reviewed": true])])
        #expect(snapshots.saved.withLock { $0.last?.transactions[1].reviewed } == true)
        #expect(store.undoable?.title == "Marked reviewed")
    }

    @Test func undoRevertsAndSendsTheReverse() async throws {
        let demo = try await demoSnapshot()
        let writer = FakeWriter()
        let store = try store(snapshots: FakeSnapshots(fresh: .success(demo)), writer: writer)
        await store.load(demo: false)
        try await store.apply(.review(demo.transactions[1], reviewed: true))
        try await store.undo()
        #expect(store.snapshot?.transactions[1].reviewed == false)
        #expect(writer.sent.withLock { $0.last } == .patch("api/transactions/t2", ["reviewed": false]))
        #expect(store.undoable == nil)
    }

    @Test func failedSendRollsBack() async throws {
        let demo = try await demoSnapshot()
        let store = try store(snapshots: FakeSnapshots(fresh: .success(demo)), writer: FakeWriter(failing: ApiError.status(500)))
        await store.load(demo: false)
        await #expect(throws: ApiError.status(500)) {
            try await store.apply(.review(demo.transactions[1], reviewed: true))
        }
        #expect(store.snapshot == demo)
        #expect(store.undoable == nil)
        #expect(store.sync == .failed("The server answered 500"))
    }

    @Test func demoEditsStayLocal() async throws {
        let writer = FakeWriter()
        let store = try store(credentials: nil, snapshots: FakeSnapshots(fresh: .failure(.missingCredentials)), writer: writer)
        await store.load(demo: true)
        let transaction = try #require(store.snapshot?.transactions[1])
        try await store.apply(.review(transaction, reviewed: true))
        #expect(store.snapshot?.transactions[1].reviewed == true)
        #expect(writer.sent.withLock { $0.isEmpty })
        #expect(store.undoable != nil)
    }

    @Test func savesAndSignsOut() async throws {
        let snapshots = FakeSnapshots(fresh: .failure(.missingCredentials))
        let store = try store(credentials: nil, snapshots: snapshots)
        try store.save(sampleCredentials)
        #expect(store.storedCredentials() == sampleCredentials)
        await store.signOut()
        #expect(store.storedCredentials() == nil)
        #expect(snapshots.cleared.withLock { $0 })
        #expect(store.snapshot == nil)
    }
}
