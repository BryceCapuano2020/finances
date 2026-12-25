import Foundation
import Synchronization
import Testing
@testable import FinancesKit

private let wholeHistory = snapshotText().replacingOccurrences(of: "2030-01-10", with: "2019-01-10")

final class HistoryWriter: ApiWriter {
    private let seen = Mutex<[String]>([])
    private let reply: Mutex<String?>

    init(_ reply: String?) { self.reply = Mutex(reply) }

    var paths: [String] { seen.withLock { $0 } }

    func answer(_ text: String?) { reply.withLock { $0 = text } }

    func send(_ request: ApiRequest) async throws -> Data {
        seen.withLock { $0.append(request.path) }
        guard request.path.hasPrefix("api/snapshot") else { return Data("{}".utf8) }
        guard let text = reply.withLock({ $0 }) else { throw ApiError.offline }
        return Data(text.utf8)
    }
}

@MainActor
struct HistoryTests {
    private let cut = #","older":{"before":"2021-01-01","firstDate":"2019-01-01","totals":[],"starts":[]}"#
    private let old = OverviewParams(period: Period(kind: .month, start: "2020-03-01", end: "2020-03-31"), day: nil)

    private func opened(_ writer: HistoryWriter) async throws -> AppStore {
        let store = try makeStore(
            snapshots: FakeSnapshots(fresh: .success(snapshotText(extra: cut))), writer: writer
        )
        await store.load(demo: false)
        return store
    }

    private func overview(_ store: AppStore) async -> Read<OverviewView>? {
        await store.read("overview", old)
    }

    @Test func anOlderMonthHasNoFigureUntilHistoryIsRead() async throws {
        let writer = HistoryWriter(wholeHistory)
        let store = try await opened(writer)
        let first = try #require(await overview(store))
        #expect(first.history == .loading)
        #expect(first.value == nil)
        await store.loadHistory()
        let read = try #require(await overview(store))
        #expect(read.history == .ready)
        #expect(read.value?.period.param == "month:2020-03-01")
    }

    @Test func aPersonPageStaysWhileHistoryIsRead() async throws {
        let store = try await opened(HistoryWriter(wholeHistory))
        let params = PersonParams(id: "Nobody Here", direction: nil, all: false)
        let read: Read<PersonPageView> = try #require(await store.read("personPage", params))
        #expect(read.history == .loading)
        #expect(read.value?.id == "Nobody Here")
        #expect(read.value?.empty == nil)
    }

    @Test func historyIsReadOnce() async throws {
        let writer = HistoryWriter(wholeHistory)
        let store = try await opened(writer)
        await store.loadHistory()
        await store.loadHistory()
        #expect(writer.paths == ["api/snapshot?to=\(store.today)"])
    }

    @Test func aFailedReadSaysSoAndReadsAgainOnRetry() async throws {
        let writer = HistoryWriter(nil)
        let store = try await opened(writer)
        await store.loadHistory()
        #expect(await overview(store)?.history == .failed)
        await store.loadHistory()
        #expect(writer.paths.count == 1)
        writer.answer(wholeHistory)
        await store.loadHistory(retry: true)
        #expect(await overview(store)?.history == .ready)
    }

    @Test func demoNeverReadsIt() async throws {
        let writer = HistoryWriter(wholeHistory)
        let store = try makeStore(writer: writer)
        await store.load(demo: true)
        await store.loadHistory()
        #expect(writer.paths.isEmpty)
    }
}
