import AppKit
import Foundation
import Synchronization
import Testing
@testable import FinancesKit

final class ReplyWriter: ApiWriter {
    let gate = Gate()
    let sent = Mutex<[ApiRequest]>([])
    let holding: Bool
    let failing: Set<Int>

    init(holding: Bool = false, failing: Set<Int> = []) {
        self.holding = holding
        self.failing = failing
    }

    func send(_ request: ApiRequest) async throws -> Data {
        let number = sent.withLock { $0.append(request); return $0.count }
        if holding, number == 1 { await gate.wait() }
        if failing.contains(number) { throw ApiError.status(500) }
        return Data(#"{"id":"manual:\#(number)"}"#.utf8)
    }

    var lines: [String] { sent.withLock { $0.map { "\($0.method.rawValue) \($0.path)" } } }
}

private let payback = snapshotText(extra: #","paybackLinks":[]"#)
    .replacingOccurrences(of: #""amountCents":-1250"#, with: #""amountCents":1250"#)

@MainActor
struct EditTests {
    private func store(_ writer: ReplyWriter) async throws -> AppStore {
        let store = try makeStore(snapshots: FakeSnapshots(fresh: .success(payback)), writer: writer)
        await store.load(demo: false)
        return store
    }

    @Test func aPaybackIsDoneBeforeItsSaveLands() async throws {
        let writer = ReplyWriter(holding: true)
        let store = try await store(writer)
        let link = Task { try await store.payback("t2", chargeId: "t1", paybackId: "t2") }
        await writer.gate.reached()
        #expect(await store.unreviewed() == ["t1"])
        #expect(store.undoable?.label == "Cafe paid back Market")
        await writer.gate.open()
        _ = try await link.value
        #expect(writer.lines == ["POST api/payback-links", "PATCH api/transactions/t2"])
    }

    @Test func undoWhileAPaybackIsSavingWaitsAndRemovesTheServerLink() async throws {
        let writer = ReplyWriter(holding: true)
        let store = try await store(writer)
        let link = Task { try await store.payback("t2", chargeId: "t1", paybackId: "t2") }
        await writer.gate.reached()
        let undo = Task { try await store.undo() }
        for _ in 0..<50 { await Task.yield() }
        #expect(writer.lines == ["POST api/payback-links"])
        await writer.gate.open()
        _ = try await link.value
        try await undo.value
        #expect(writer.lines.suffix(2) == ["PATCH api/transactions/t2", "DELETE api/payback-links/manual:1"])
        #expect(await store.unreviewed() == ["t2", "t1"])
    }

    @Test func aFailedPaybackBringsTheCardBackAndOffersNoUndo() async throws {
        let store = try await store(ReplyWriter(failing: [1]))
        await #expect(throws: ApiError.status(500)) {
            try await store.payback("t2", chargeId: "t1", paybackId: "t2")
        }
        #expect(await store.unreviewed() == ["t2", "t1"])
        #expect(store.undoable == nil)
    }

    @Test func createsATagAndAnswersWithTheServerId() async throws {
        let writer = ReplyWriter()
        let store = try await store(writer)
        let id = try #require(try await store.createTag("Trip"))
        #expect(id == "manual:1")
        try await store.setTags("t1", [id])
        #expect(writer.lines == ["POST api/tags", "PUT api/transactions/t1/tags"])
        let page: TransactionPageView? = await store.view("transaction", IdParams("t1"))
        #expect(page?.tags == [NamedId(id: "manual:1", name: "Trip")])
    }

    @Test func loadsOlderRowsIntoTheList() async throws {
        let older = #"[{"id":"old","accountId":"a1","date":"2025-03-02","amountCents":-900,"merchant":"Bakery","rawDescription":"BAKERY","categoryId":"c1","notes":"","pending":false,"reviewed":true}]"#
        let store = try makeStore(writer: PageWriter(older))
        await store.load(demo: false)
        #expect(try await store.loadOlder(TransactionsQuery()) == true)
        let list: TransactionsView? = await store.view("transactions", TransactionsParams())
        #expect(list?.groups.flatMap(\.rows).map(\.id) == ["t2", "t1", "old"])
    }

    @Test func aPatchKeepsAnExplicitNull() throws {
        let data = try JSONEncoder().encode(RowPatch(categoryId: .some(nil)))
        #expect(String(decoding: data, as: UTF8.self) == #"{"categoryId":null}"#)
        #expect(try JSONDecoder().decode(RowPatch.self, from: data) == RowPatch(categoryId: .some(nil)))
    }

    @Test func everySymbolExists() {
        for symbol in CategorySymbol.byKey.values {
            #expect(NSImage(systemSymbolName: symbol, accessibilityDescription: nil) != nil, "\(symbol)")
        }
    }
}

final class PageWriter: ApiWriter {
    let page: String

    init(_ page: String) { self.page = page }

    func send(_ request: ApiRequest) async throws -> Data {
        Data(page.utf8)
    }
}

struct ReviewGateTests {
    let start = ContinuousClock.now

    private func gate(showing card: String) -> ReviewGate {
        var gate = ReviewGate()
        gate.show(card, at: start)
        return gate
    }

    @Test func aSecondTapDuringASaveNeverActs() {
        var gate = gate(showing: "a")
        let later = start + .seconds(1)
        let acted1 = gate.begin("a", at: later)
        #expect(acted1)
        let acted2 = gate.begin("a", at: later + .seconds(1))
        #expect(!acted2)
    }

    @Test(arguments: [150, 170, 230, 290])
    func aDoubleTapNeverConfirmsTheNextCard(gap: Int) {
        var gate = gate(showing: "a")
        let tap = start + .seconds(1)
        let acted1 = gate.begin("a", at: tap)
        #expect(acted1)
        gate.show("b", at: tap)
        let acted2 = gate.begin("a", at: tap + .milliseconds(gap))
        #expect(!acted2)
        let acted3 = gate.begin("b", at: tap + .milliseconds(gap))
        #expect(!acted3)
    }

    @Test func theNextCardActsOnceItSettles() {
        var gate = gate(showing: "a")
        let tap = start + .seconds(1)
        let acted1 = gate.begin("a", at: tap)
        #expect(acted1)
        gate.show("b", at: tap)
        let acted2 = gate.begin("b", at: tap + ReviewGate.settle)
        #expect(acted2)
    }

    @Test func aTapThatChangedNothingFreesTheCard() {
        var gate = gate(showing: "a")
        let acted1 = gate.begin("a", at: start + .seconds(1))
        #expect(acted1)
        gate.end()
        let acted2 = gate.begin("a", at: start + .seconds(2))
        #expect(acted2)
    }
}

@MainActor
struct ReviewUndoTests {
    @Test func theTokenArrivesBeforeTheSaveLands() async throws {
        let writer = ReplyWriter(holding: true)
        let store = try makeStore(writer: writer)
        await store.load(demo: false)
        let tokens = Mutex<[Int]>([])
        let save = Task { try await store.patch(["t2"], RowPatch(reviewed: true)) { token in tokens.withLock { $0.append(token) } } }
        await writer.gate.reached()
        #expect(tokens.withLock { $0.count } == 1)
        await writer.gate.open()
        try await save.value
    }

    @Test func anEditThatChangesNothingKeepsTheToastAndGivesNoToken() async throws {
        let store = try makeStore()
        await store.load(demo: false)
        try await store.review("t2", true)
        let toast = store.undoable
        let tokens = Mutex<[Int]>([])
        try await store.patch(["t2"], RowPatch(reviewed: true)) { token in tokens.withLock { $0.append(token) } }
        #expect(store.undoable == toast)
        #expect(tokens.withLock { $0.isEmpty })
    }

    @Test func aFailedSingleWriteReadsAgain() async throws {
        let snapshots = FakeSnapshots()
        let store = try makeStore(snapshots: snapshots, writer: FakeWriter(failing: ApiError.status(409)))
        await store.load(demo: false)
        await #expect(throws: ApiError.status(409)) { try await store.review("t2", true) }
        #expect(snapshots.days.withLock { $0.count } == 2)
        #expect(store.sync == .failed("The server answered 409"))
    }
}

@MainActor
struct DeleteTests {
    private func store(_ writer: ReplyWriter) async throws -> AppStore {
        let store = try makeStore(writer: writer)
        await store.load(demo: false)
        return store
    }

    @Test func nothingIsSentWhileUndoIsStillOffered() async throws {
        let writer = ReplyWriter()
        let store = try await store(writer)
        try await store.delete("t2")
        #expect(await store.unreviewed() == ["t1"])
        try await store.undo()
        #expect(await store.unreviewed() == ["t2", "t1"])
        #expect(writer.lines.isEmpty)
    }

    @Test func theDeleteIsSentWhenTheToastGoesAway() async throws {
        let writer = ReplyWriter()
        let store = try await store(writer)
        try await store.delete("t2")
        store.dismissUndo()
        for _ in 0..<200 where writer.lines.isEmpty { await Task.yield() }
        #expect(writer.lines == ["DELETE api/transactions"])
    }

    @Test func theNextEditSendsTheDeleteFirst() async throws {
        let writer = ReplyWriter()
        let store = try await store(writer)
        try await store.delete("t2")
        try await store.review("t1", true)
        #expect(writer.lines == ["DELETE api/transactions", "PATCH api/transactions/t1"])
    }
}

final class ListWriter: ApiWriter {
    let sent = Mutex<[String]>([])

    func send(_ request: ApiRequest) async throws -> Data {
        sent.withLock { $0.append("\(request.method.rawValue) \(request.path)") }
        let list = request.path == "api/insights"
            ? #"[{"key":"k","title":"Dining up","figures":[],"subjectIds":[]}]"#
            : #"[{"id":"f1","name":"Out","query":{"direction":"out"}}]"#
        return Data((request.method == .get ? list : "{}").utf8)
    }
}

@MainActor
struct ListTests {
    @Test func loadsSavedFiltersAndHoldsADismissedInsight() async throws {
        let writer = ListWriter()
        let store = try makeStore(writer: writer)
        await store.load(demo: false)
        await store.loadLists()
        let saved: SavedFiltersView? = await store.view("savedFilters", SavedFiltersParams(query: TransactionsQuery()))
        #expect(saved?.filters.map(\.name) == ["Out"])
        try await store.dismissInsight("k")
        #expect(writer.sent.withLock { $0 } == ["GET api/saved-filters", "GET api/insights"])
        store.dismissUndo()
        for _ in 0..<200 where writer.sent.withLock({ $0.count }) < 3 { await Task.yield() }
        #expect(writer.sent.withLock { $0.last } == "POST api/insights/k/dismiss")
    }
}

private struct NewerFilterWriter: ApiWriter {
    func send(_ request: ApiRequest) async throws -> Data {
        let list = request.path == "api/insights"
            ? "[]"
            : #"[{"id":"f1","name":"Not Dining","query":{"direction":"out","exceptSomething":["c1"]}}]"#
        return Data(list.utf8)
    }
}

@MainActor
struct NewerFilterTests {
    @Test func aFilterWithAnUnknownKeyHasNoQueryToApply() async throws {
        let store = try makeStore(writer: NewerFilterWriter())
        await store.load(demo: false)
        await store.loadLists()
        let saved: SavedFiltersView? = await store.view("savedFilters", SavedFiltersParams(query: TransactionsQuery()))
        let filter = try #require(saved?.filters.first)
        #expect(filter.name == "Not Dining")
        #expect(filter.query == nil)
        #expect(filter.note == "Update the app")
    }
}

@MainActor
struct HeldTests {
    private func store(_ writer: any ApiWriter, snapshot: String = snapshotText()) async throws -> AppStore {
        let store = try makeStore(snapshots: FakeSnapshots(fresh: .success(snapshot)), writer: writer)
        await store.load(demo: false)
        return store
    }

    private func settle(_ until: () -> Bool) async {
        for _ in 0..<500 where !until() { await Task.yield() }
    }

    @Test func undoGoesAwayOnceTheDeleteIsSent() async throws {
        let writer = ReplyWriter()
        let store = try await store(writer)
        try await store.delete("t2")
        store.flush()
        #expect(store.undoable == nil)
    }

    @Test func switchingToDemoStillSendsTheDelete() async throws {
        let writer = ReplyWriter()
        let store = try await store(writer)
        try await store.delete("t2")
        await store.load(demo: true)
        await settle { !writer.lines.isEmpty }
        #expect(writer.lines == ["DELETE api/transactions"])
    }

    @Test func signingOutStillSendsTheDelete() async throws {
        let writer = ReplyWriter()
        let store = try await store(writer)
        try await store.delete("t2")
        await store.signOut()
        #expect(writer.lines == ["DELETE api/transactions"])
    }

    @Test func unlinkingWhileTheLinkSavesUsesTheServerId() async throws {
        let writer = ReplyWriter(holding: true)
        let store = try await store(writer, snapshot: payback)
        let link = Task { try await store.link("t2", chargeId: "t1") }
        await writer.gate.reached()
        let unlink = Task { try await store.link("t2", chargeId: nil) }
        for _ in 0..<50 { await Task.yield() }
        await writer.gate.open()
        try await link.value
        try await unlink.value
        #expect(writer.lines.last == "DELETE api/payback-links/manual:1")
    }

    @Test func anInsightAlreadyGoneStaysDismissed() async throws {
        let store = try await store(GoneWriter())
        await store.loadLists()
        try await store.dismissInsight("k")
        store.dismissUndo()
        for _ in 0..<500 { await Task.yield() }
        #expect(store.sync == .idle)
    }
}

private struct GoneWriter: ApiWriter {
    func send(_ request: ApiRequest) async throws -> Data {
        if request.method != .get { throw ApiError.status(404) }
        return try await ListWriter().send(request)
    }
}
