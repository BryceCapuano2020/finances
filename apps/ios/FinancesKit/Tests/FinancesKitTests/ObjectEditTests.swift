import Foundation
import Testing
@testable import FinancesKit

private let twoCategories = snapshotText().replacingOccurrences(
    of: #""emoji":"","disabled":false}]"#,
    with: #""emoji":"","disabled":false},{"id":"c2","name":"Dining","group":"Food","kind":"expense","variability":"flexible","rollover":false,"emoji":"","disabled":false}]"#
)

@MainActor
struct ObjectEditTests {
    private func store(_ writer: ReplyWriter) async throws -> AppStore {
        let store = try makeStore(snapshots: FakeSnapshots(fresh: .success(twoCategories)), writer: writer)
        await store.load(demo: false)
        return store
    }

    private func page(_ store: AppStore, _ id: String) async -> CategoryPageView? {
        await store.view("categoryPage", CategoryPageParams(id: id, month: nil))
    }

    @Test func aMergeWaitsForTheToastAndUndoSendsNothing() async throws {
        let writer = ReplyWriter()
        let store = try await store(writer)
        try await store.mergeCategory("c1", into: "c2", verb: "Merged")
        #expect(await page(store, "c1")?.missing != nil)
        #expect(store.undoable?.label == "Merged Groceries into Dining")
        #expect(writer.lines.isEmpty)
        try await store.undo()
        #expect(await page(store, "c1")?.name == "Groceries")
        #expect(writer.lines.isEmpty)
    }

    @Test func aDeleteIsSentOnceTheToastGoes() async throws {
        let writer = ReplyWriter()
        let store = try await store(writer)
        try await store.mergeCategory("c1", into: "c2", verb: "Deleted")
        await store.flush()?.value
        #expect(writer.lines == ["POST api/categories/c1/merge"])
    }

    @Test func aPlanSavesAtOnce() async throws {
        let writer = ReplyWriter()
        let store = try await store(writer)
        let month = try #require(await page(store, "c1")?.month)
        try await store.planCategory("c1", month: month, cents: 40000)
        #expect(writer.lines == ["PUT api/budget/\(month)/c1"])
        #expect(await page(store, "c1")?.plan?.cents == 40000)
    }

    @Test func aRenameReadsTheServerRowsThenPatchesThem() async throws {
        let writer = PagedWriter()
        let store = try makeStore(snapshots: FakeSnapshots(fresh: .success(twoCategories)), writer: writer)
        await store.load(demo: false)
        try await store.renameMerchant("Market", to: "Corner Stall")
        #expect(writer.lines.first?.hasPrefix("GET api/transactions?text=Market&") == true)
        #expect(writer.lines.last == "PATCH api/transactions")
        let renamed: MerchantPageView? = await store.view("merchantPage", MerchantParams(id: "Market", rhythm: false))
        #expect(renamed?.name == "Corner Stall")
    }
}

final class PagedWriter: ApiWriter {
    private let writer = ReplyWriter()

    var lines: [String] { writer.lines }

    func send(_ request: ApiRequest) async throws -> Data {
        let reply = try await writer.send(request)
        return request.method == .get ? Data("[]".utf8) : reply
    }
}
