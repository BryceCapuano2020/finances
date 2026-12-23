import Foundation
import Synchronization
import Testing
@testable import FinancesKit

final class FakeSource: SnapshotSource {
    let ranges = Mutex<[String]>([])

    func snapshot(from: String, to: String) async throws -> String {
        ranges.withLock { $0.append("\(from)..\(to)") }
        return snapshotText()
    }
}

struct SnapshotStoreTests {
    let file = URL.temporaryDirectory.appending(path: "finances-\(UUID().uuidString)/snapshot.json")

    @Test func protectsTheCacheByDefault() async {
        let store = SnapshotStore(source: FakeSource(), file: file)
        #expect(await store.protection == .completeFileProtection)
    }

    @Test func startsEmpty() async {
        let store = SnapshotStore(source: FakeSource(), file: file, protection: [])
        #expect(await store.cached() == nil)
    }

    @Test func fetchesTheHistoryWindow() async throws {
        let source = FakeSource()
        let store = SnapshotStore(source: source, file: file, protection: [])
        #expect(try await store.fetch(today: "2030-01-15") == snapshotText())
        #expect(source.ranges.withLock { $0 } == ["2029-01-01..2030-01-15"])
        #expect(await store.cached() == nil)
    }

    @Test func savesTheTextAsGivenAndClearsIt() async {
        let store = SnapshotStore(source: FakeSource(), file: file, protection: [])
        await store.save(snapshotText())
        let reopened = SnapshotStore(source: FakeSource(), file: file, protection: [])
        #expect(await reopened.cached() == snapshotText())
        await store.clear()
        #expect(await reopened.cached() == nil)
    }
}
