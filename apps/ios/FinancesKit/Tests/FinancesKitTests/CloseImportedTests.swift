import Foundation
import Testing
@testable import FinancesKit

private let replaced = snapshotText()
    .replacingOccurrences(of: #""source":"manual""#, with: #""source":"monarch""#)
    .replacingOccurrences(
        of: #""updatedAt":"2030-01-15T00:00:00Z"}]"#,
        with: #""updatedAt":"2030-01-15T00:00:00Z"},{"id":"a2","source":"plaid","externalId":"x2","name":"New","institution":"Sample Bank","type":"cash","subtype":"checking","balanceCents":1000,"updatedAt":"2030-01-15T00:00:00Z","partOf":"a1","partCents":1000,"partOn":"2030-01-01"}]"#
    )

private func ok(_ body: String) -> ApiReply { ApiReply(status: 200, body: body) }

@MainActor
struct CloseImportedTests {
    private func opened(_ writer: ApiWriter) async throws -> AppStore {
        let store = try makeStore(snapshots: FakeSnapshots(fresh: .success(replaced)), writer: writer)
        await store.load(demo: false)
        return store
    }

    private func closing(_ store: AppStore) async -> AccountCloseView.Closing? {
        (await store.view("accountClose", IdParams("a1")) as AccountCloseView?)?.closing
    }

    private func page(_ store: AppStore) async -> AccountPageView.Page? {
        (await store.view("account", AccountParams(id: "a1", demo: true)) as AccountPageView?)?.account
    }

    @Test func showsTheThreeFiguresBeforeAnythingIsSent() async throws {
        let writer = ScriptedWriter { _, _ in ok("{}") }
        let store = try await opened(writer)
        #expect(await closing(store)?.figures.map(\.label) == ["Now", "After", "Change"])
        #expect(writer.sent.withLock { $0 }.isEmpty)
    }

    @Test func closesOnceTheServerTakesItAndUndoBringsItBack() async throws {
        let writer = ScriptedWriter { _, _ in ok(#"{"changeId":"c9"}"#) }
        let store = try await opened(writer)
        let before = await closing(store)
        try await store.closeImported("a1")
        #expect(await closing(store) == nil)
        #expect(await page(store)?.closed != nil)
        #expect(store.undoable?.label == "Everyday Checking closed")
        try await store.undo()
        #expect(await closing(store) == before)
        #expect(writer.sent.withLock { $0 } == ["PATCH api/accounts/a1", "POST api/changes/c9/undo"])
    }

    @Test func offersUndoOnlyOnceALateServerHasAccepted() async throws {
        let writer = HeldWriter(failing: [])
        let store = try await opened(writer)
        let close = Task { try await store.closeImported("a1") }
        await writer.gate.reached()
        #expect(store.undoable == nil)
        await writer.gate.open()
        try await close.value
        #expect(store.undoable?.label == "Everyday Checking closed")
    }

    @Test func offersUndoInDemoToo() async throws {
        let store = try makeStore()
        await store.load(demo: true)
        try await store.sample()
        try await store.closeImported("brokerage")
        #expect(store.undoable?.label.hasSuffix("closed") == true)
    }

    @Test(arguments: [409, 500]) func aRefusalChangesNothingAndSaysSo(_ status: Int) async throws {
        let writer = ScriptedWriter { _, _ in ApiReply(status: status, body: #"{"error":"Not now"}"#) }
        let store = try await opened(writer)
        let before = await closing(store)
        await #expect(throws: (any Error).self) { try await store.closeImported("a1") }
        #expect(await closing(store) == before)
        #expect(store.undoable == nil)
        #expect(store.sync != .idle)
    }

    @Test func offlineChangesNothing() async throws {
        let store = try await opened(FakeWriter(failing: ApiError.offline))
        let before = await closing(store)
        await #expect(throws: (any Error).self) { try await store.closeImported("a1") }
        #expect(await closing(store) == before)
        #expect(store.sync == .offline)
    }
}
