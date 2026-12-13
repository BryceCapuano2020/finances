import Foundation
import Synchronization
import Testing
@testable import FinancesKit

final class FakeSnapshots: SnapshotLoading {
    let stored: Snapshot?
    let fresh: Result<Snapshot, ApiError>
    let days = Mutex<[String]>([])

    init(cached: Snapshot? = nil, fresh: Result<Snapshot, ApiError>) {
        stored = cached
        self.fresh = fresh
    }

    let cleared = Mutex(false)

    func cached() async -> Snapshot? { stored }
    func clear() async { cleared.withLock { $0 = true } }

    func refresh(today: String) async throws -> Snapshot {
        days.withLock { $0.append(today) }
        return try fresh.get()
    }
}

@MainActor
struct RoomsModelTests {
    let expected = [
        RoomRow(label: "Spending", value: "$58"),
        RoomRow(label: "Review", value: "1"),
        RoomRow(label: "Plan", value: "$245"),
        RoomRow(label: "Wealth", value: "$2,100"),
    ]

    func model(credentials: Credentials?, snapshots: FakeSnapshots) throws -> RoomsModel {
        RoomsModel(logic: try Stub.logic(), credentials: MemoryCredentialStore(credentials), snapshots: snapshots)
    }

    @Test func demoShowsTheFourRooms() async throws {
        let model = try model(credentials: nil, snapshots: FakeSnapshots(fresh: .failure(.missingCredentials)))
        await model.load(demo: true)
        #expect(model.rows == expected)
        #expect(model.status == .ready)
    }

    @Test func asksForCredentialsWhenThereAreNone() async throws {
        let model = try model(credentials: nil, snapshots: FakeSnapshots(fresh: .failure(.missingCredentials)))
        await model.load(demo: false)
        #expect(model.rows.isEmpty)
        #expect(model.status == .needsCredentials)
    }

    @Test func showsTheRefreshedSnapshot() async throws {
        let demo = try await Stub.logic().demo().snapshot
        let snapshots = FakeSnapshots(fresh: .success(demo))
        let model = try model(credentials: sampleCredentials, snapshots: snapshots)
        await model.load(demo: false)
        #expect(model.status == .ready)
        #expect(model.rows.map(\.label) == expected.map(\.label))
        #expect(snapshots.days.withLock { $0.count } == 1)
    }

    @Test func keepsCachedRowsWhenAccessExpires() async throws {
        let demo = try await Stub.logic().demo().snapshot
        let model = try model(credentials: sampleCredentials, snapshots: FakeSnapshots(cached: demo, fresh: .failure(.expired)))
        await model.load(demo: false)
        #expect(model.status == .expired)
        #expect(model.rows.map(\.label) == expected.map(\.label))
    }

    @Test func savesAndSignsOut() async throws {
        let snapshots = FakeSnapshots(fresh: .failure(.missingCredentials))
        let model = try model(credentials: nil, snapshots: snapshots)
        try model.save(sampleCredentials)
        #expect(model.storedCredentials() == sampleCredentials)
        await model.signOut()
        #expect(model.storedCredentials() == nil)
        #expect(snapshots.cleared.withLock { $0 })
        #expect(model.rows.isEmpty)
    }
}
