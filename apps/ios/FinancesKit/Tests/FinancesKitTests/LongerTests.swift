import Foundation
import Synchronization
import Testing
@testable import FinancesKit

final class PathWriter: ApiWriter {
    private let seen = Mutex<[String]>([])
    private let answer: String?

    init(answering answer: String? = nil) { self.answer = answer }

    var paths: [String] { seen.withLock { $0 } }

    func send(_ request: ApiRequest) async throws -> Data {
        seen.withLock { $0.append(request.path) }
        return Data((answer ?? snapshotText()).utf8)
    }
}

@MainActor
struct LongerTests {
    @Test func readsTheLongerSnapshotOncePerChangeOfTheData() async throws {
        let writer = PathWriter()
        let store = try makeStore(writer: writer)
        await store.load(demo: false)
        await store.loadLonger(from: "2028-02-01")
        await store.loadLonger(from: "2028-02-01")
        #expect(writer.paths == ["api/snapshot?from=2028-02-01&to=\(store.today)"])
        await store.load(demo: false)
        await store.loadLonger(from: "2028-02-01")
        #expect(writer.paths.count == 2)
    }

    @Test func readsAgainForAnEarlierStartOnly() async throws {
        let writer = PathWriter()
        let store = try makeStore(writer: writer)
        await store.load(demo: false)
        await store.loadLonger(from: "2028-02-01")
        await store.loadLonger(from: "2028-01-15")
        await store.loadLonger(from: "2028-02-01")
        #expect(writer.paths.map { $0.prefix(32) } == ["api/snapshot?from=2028-02-01&to=", "api/snapshot?from=2028-01-15&to="])
    }

    @Test func demoNeverReadsIt() async throws {
        let writer = PathWriter()
        let store = try makeStore(writer: writer)
        await store.load(demo: true)
        await store.loadLonger(from: "2028-02-01")
        #expect(writer.paths.isEmpty)
    }
}

final class OlderWriter: ApiWriter {
    private let reply: Mutex<String?>

    init(_ reply: String?) { self.reply = Mutex(reply) }

    func send(_ request: ApiRequest) async throws -> Data {
        guard let text = reply.withLock({ $0 }) else { throw ApiError.offline }
        return Data(text.utf8)
    }
}

@MainActor
struct LongerStateTests {
    private let cut = #","older":{"before":"2029-12-01","firstDate":"2028-01-01","totals":[]}"#

    private func opened(_ reply: String?) async throws -> AppStore {
        let store = try makeStore(
            snapshots: FakeSnapshots(fresh: .success(snapshotText(extra: cut))), writer: OlderWriter(reply)
        )
        await store.load(demo: false)
        return store
    }

    private func overview(_ store: AppStore) async throws -> OverviewView {
        let period = Period(kind: .month, start: "2030-01-01", end: "2030-01-31")
        return try #require(await store.view("overview", OverviewParams(period: period, day: nil)) as OverviewView?)
    }

    private func averaged(_ view: OverviewView) -> Bool {
        !view.chart.reference.isEmpty || view.chart.ends.contains { $0.on == .reference }
    }

    @Test func theScheduleAsksForTwoYears() async throws {
        let store = try await opened(nil)
        let view: ScheduleView? = await store.view("schedule")
        #expect(view?.longer != nil)
    }

    @Test func drawsNoAverageWhileItLoads() async throws {
        let store = try await opened(nil)
        let view = try await overview(store)
        #expect(view.longer != nil)
        #expect(view.chart.note == nil)
        #expect(!averaged(view))
    }

    @Test(arguments: [nil, "<html>Sign in</html>"] as [String?])
    func drawsNoAverageAndSaysSoAfterItFailed(reply: String?) async throws {
        let store = try await opened(reply)
        await store.loadLonger(from: try #require(try await overview(store).longer).from)
        let view = try await overview(store)
        #expect(view.chart.note == "Could not load the average")
        #expect(!averaged(view))
    }
}
