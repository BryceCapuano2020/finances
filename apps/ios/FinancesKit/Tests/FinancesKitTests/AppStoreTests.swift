import Foundation
import Synchronization
import Testing
@testable import FinancesKit

final class FakeSnapshots: SnapshotLoading {
    let stored: String?
    let fresh: Mutex<Result<String, ApiError>>
    let days = Mutex<[String]>([])
    let saved = Mutex<[String]>([])
    let cleared = Mutex(false)

    init(cached: String? = nil, fresh: Result<String, ApiError> = .success(snapshotText())) {
        stored = cached
        self.fresh = Mutex(fresh)
    }

    func cached() async -> String? { stored }
    func save(_ text: String) async { saved.withLock { $0.append(text) } }
    func clear() async { cleared.withLock { $0 = true } }

    func fetch(today: String) async throws -> String {
        days.withLock { $0.append(today) }
        return try fresh.withLock { $0 }.get()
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

func patch(_ id: String, _ reviewed: Bool) -> ApiRequest {
    ApiRequest(method: .patch, path: "api/transactions/\(id)", body: "{\"reviewed\":\(reviewed)}")
}

@MainActor
func makeStore(
    credentials: Credentials? = sampleCredentials,
    snapshots: SnapshotLoading = FakeSnapshots(),
    writer: ApiWriter = FakeWriter()
) throws -> AppStore {
    AppStore(
        logic: try Shared.logic(), credentials: MemoryCredentialStore(credentials),
        snapshots: snapshots, writer: writer
    )
}

extension AppStore {
    func unreviewed() async -> [String] {
        (await view("review") as ReviewView?)?.visit.map(\.id) ?? []
    }
}

func reviewedRows(_ text: String?) -> [String] {
    let object = text.flatMap { try? JSONSerialization.jsonObject(with: Data($0.utf8)) as? [String: Any] }
    let rows = object?["transactions"] as? [[String: Any]] ?? []
    return rows.filter { $0["reviewed"] as? Bool == true }.compactMap { $0["id"] as? String }
}

@MainActor
struct AppStoreTests {
    @Test func demoLoadsWithoutNetwork() async throws {
        let snapshots = FakeSnapshots(fresh: .failure(.missingCredentials))
        let store = try makeStore(credentials: nil, snapshots: snapshots)
        await store.load(demo: true)
        #expect(store.hasData)
        #expect(store.sync == .idle)
        #expect(await !store.unreviewed().isEmpty)
        #expect(snapshots.days.withLock { $0.isEmpty })
    }

    @Test func asksForCredentialsWhenThereAreNone() async throws {
        let store = try makeStore(credentials: nil)
        await store.load(demo: false)
        #expect(!store.hasData)
        #expect(store.sync == .needsCredentials)
    }

    @Test(arguments: [ApiError.expired, .offline])
    func keepsTheCacheWhenTheFetchFails(failure: ApiError) async throws {
        let store = try makeStore(snapshots: FakeSnapshots(cached: snapshotText(), fresh: .failure(failure)))
        await store.load(demo: false)
        #expect(await store.unreviewed() == ["t2", "t1"])
        #expect(store.sync == AppStore.sync(for: failure))
    }

    @Test func cachesTheResponseAsItCame() async throws {
        let text = snapshotText(extra: #","preferences":{"showCents":true}"#)
        let snapshots = FakeSnapshots(fresh: .success(text))
        let store = try makeStore(snapshots: snapshots)
        await store.load(demo: false)
        #expect(snapshots.saved.withLock { $0 } == [text])
        let review: ReviewView? = await store.view("review")
        #expect(review?.card?.amount.text == "$12.50")
    }

    @Test func ignoresACacheItCannotRead() async throws {
        let store = try makeStore(snapshots: FakeSnapshots(cached: "not json", fresh: .failure(.offline)))
        await store.load(demo: false)
        #expect(!store.hasData)
        #expect(store.sync == .offline)
    }

    @Test func aResponseThatIsNoSnapshotIsNeverCached() async throws {
        let snapshots = FakeSnapshots(fresh: .success(#"{"error":"busy"}"#))
        let store = try makeStore(snapshots: snapshots)
        await store.load(demo: false)
        #expect(!store.hasData)
        #expect(snapshots.saved.withLock { $0.isEmpty })
    }

    @Test func editAppliesSendsCachesAndOffersUndo() async throws {
        let snapshots = FakeSnapshots()
        let writer = FakeWriter()
        let store = try makeStore(snapshots: snapshots, writer: writer)
        await store.load(demo: false)
        try await store.review("t2", true)
        #expect(await store.unreviewed() == ["t1"])
        #expect(writer.sent.withLock { $0 } == [patch("t2", true)])
        #expect(reviewedRows(snapshots.saved.withLock { $0.last }) == ["t2"])
        #expect(store.undoable?.label == "Marked reviewed")
    }

    @Test func undoRevertsAndSendsTheReverse() async throws {
        let writer = FakeWriter()
        let store = try makeStore(writer: writer)
        await store.load(demo: false)
        try await store.review("t2", true)
        try await store.undo()
        #expect(await store.unreviewed() == ["t2", "t1"])
        #expect(writer.sent.withLock { $0.last } == patch("t2", false))
        #expect(store.undoable == nil)
    }

    @Test func undoWorksAfterARefresh() async throws {
        let snapshots = FakeSnapshots()
        let writer = FakeWriter()
        let store = try makeStore(snapshots: snapshots, writer: writer)
        await store.load(demo: false)
        try await store.review("t2", true)
        snapshots.fresh.withLock { $0 = .success(snapshotText(reviewed: ["t2"], asOf: "2030-01-16")) }
        await store.load(demo: false)
        #expect(await store.unreviewed() == ["t1"])
        try await store.undo()
        #expect(await store.unreviewed() == ["t2", "t1"])
        #expect(writer.sent.withLock { $0.last } == patch("t2", false))
    }

    @Test func failedSendRollsBack() async throws {
        let store = try makeStore(writer: FakeWriter(failing: ApiError.status(500)))
        await store.load(demo: false)
        await #expect(throws: ApiError.status(500)) { try await store.review("t2", true) }
        #expect(await store.unreviewed() == ["t2", "t1"])
        #expect(store.undoable == nil)
        #expect(store.sync == .failed("The server answered 500"))
    }

    @Test func readsAgainWhenOnlyTheServerCanJudge() async throws {
        let snapshots = FakeSnapshots(fresh: .success(snapshotText(extra: #","serverJudged":{"groups":[],"unposted":[]}"#)))
        let store = try makeStore(snapshots: snapshots)
        await store.load(demo: false)
        try await store.review("t2", true)
        #expect(snapshots.days.withLock { $0.count } == 2)
        #expect(store.undoable != nil)
    }

    @Test func demoEditsStayLocal() async throws {
        let writer = FakeWriter()
        let snapshots = FakeSnapshots()
        let store = try makeStore(credentials: nil, snapshots: snapshots, writer: writer)
        await store.load(demo: true)
        let first = try #require(await store.unreviewed().first)
        func reviewed() async -> Bool? {
            (await store.view("transaction", IdParams(first)) as TransactionPageView?)?.isOn("reviewed")
        }
        #expect(await reviewed() == false)
        try await store.review(first, true)
        #expect(await reviewed() == true)
        #expect(store.undoable != nil)
        try await store.undo()
        #expect(await reviewed() == false)
        #expect(writer.sent.withLock { $0.isEmpty })
        #expect(snapshots.saved.withLock { $0.isEmpty })
    }

    @Test func savesAndSignsOut() async throws {
        let snapshots = FakeSnapshots()
        let store = try makeStore(credentials: nil, snapshots: snapshots)
        try store.save(sampleCredentials)
        #expect(store.storedCredentials() == sampleCredentials)
        await store.load(demo: false)
        await store.signOut()
        #expect(store.storedCredentials() == nil)
        #expect(snapshots.cleared.withLock { $0 })
        #expect(!store.hasData)
        #expect(await store.view("review") as ReviewView? == nil)
    }
}
