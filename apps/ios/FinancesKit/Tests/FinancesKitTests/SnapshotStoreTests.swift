import Foundation
import Synchronization
import Testing
@testable import FinancesKit

final class FakeSource: SnapshotSource {
    let snapshot: Snapshot
    let ranges = Mutex<[String]>([])

    init(_ snapshot: Snapshot) { self.snapshot = snapshot }

    func snapshot(from: String, to: String) async throws -> Snapshot {
        ranges.withLock { $0.append("\(from)..\(to)") }
        return snapshot
    }
}

struct SnapshotStoreTests {
    let file = URL.temporaryDirectory.appending(path: "finances-\(UUID().uuidString)/snapshot.json")

    @Test func protectsTheCacheByDefault() async {
        let store = SnapshotStore(source: FakeSource(.empty), file: file)
        #expect(await store.protection == .completeFileProtection)
    }

    @Test func startsEmpty() async {
        let store = SnapshotStore(source: FakeSource(.empty), file: file, protection: [])
        #expect(await store.cached() == nil)
    }

    @Test func refreshFetchesTheHistoryWindowAndCachesIt() async throws {
        let demo = try await Stub.logic().demo().snapshot
        let source = FakeSource(demo)
        let store = SnapshotStore(source: source, file: file, protection: [])
        #expect(try await store.refresh(today: "2030-01-15") == demo)
        #expect(source.ranges.withLock { $0 } == ["2029-01-01..2030-01-15"])
        let reopened = SnapshotStore(source: source, file: file, protection: [])
        #expect(await reopened.cached() == demo)
    }

    @Test func clearRemovesTheCache() async throws {
        let store = SnapshotStore(source: FakeSource(.empty), file: file, protection: [])
        _ = try await store.refresh(today: "2030-01-15")
        await store.clear()
        #expect(await store.cached() == nil)
    }

    @Test func saveCachesTheSnapshot() async throws {
        let demo = try await Stub.logic().demo().snapshot
        let store = SnapshotStore(source: FakeSource(.empty), file: file, protection: [])
        await store.save(demo)
        #expect(await store.cached() == demo)
    }

    @Test func aRefreshThatOutlivesClearCachesNothing() async throws {
        let source = ClearingSource()
        let store = SnapshotStore(source: source, file: file, protection: [])
        source.store.withLock { $0 = store }
        _ = try await store.refresh(today: "2030-01-15")
        #expect(await store.cached() == nil)
    }
}

final class ClearingSource: SnapshotSource {
    let store = Mutex<SnapshotStore?>(nil)

    func snapshot(from: String, to: String) async throws -> Snapshot {
        await store.withLock { $0 }?.clear()
        return .empty
    }
}
