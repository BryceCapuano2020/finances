import Foundation
import Testing
@testable import FinancesKit

private let undo = ActivityAction(
    label: "Undo sync", spoken: "Undo sync for Example Bank", path: "api/plaid/runs/r1/undo", body: nil,
    op: ActivityOp(kind: "run", id: "r1", ids: nil, itemId: nil, done: "Undid sync for Example Bank", key: nil)
)

private let edited = #"{"error":"Edited after the sync: 2 edits","edits":2,"droppable":true}"#
private let blocked = #"{"error":"Edited after the sync: 1 edit","edits":1,"droppable":false,"blockers":[{"type":"rule","id":"x","name":"Rule Cafe","date":""}],"more":0}"#

private func refusing(_ body: String) -> ScriptedWriter {
    ScriptedWriter { request, _ in
        request.body == nil ? ApiReply(status: 409, body: body) : ApiReply(status: 200, body: #"{"ok":true,"dropped":2}"#)
    }
}

@MainActor
struct RunAskTests {
    private func opened(_ writer: ScriptedWriter) async throws -> (AppStore, RunAsk) {
        let store = try makeStore(writer: writer)
        await store.load(demo: false)
        return (store, RunAsk())
    }

    private func sent(_ writer: ScriptedWriter) -> [String] {
        writer.bodies.withLock { $0 }
    }

    @Test(.enabled(if: Golden.ready))
    func refusedThenCancelledSendsOneUndoThatDropsNothing() async throws {
        let writer = refusing(edited)
        let (store, ask) = try await opened(writer)
        let first = try await ask.undo(undo, in: store)
        #expect(first?.toast == nil)
        #expect(ask.asked?.run == "r1")
        #expect(ask.asked?.view.asking == "2 edits would be lost")
        ask.cancel()
        #expect(try await ask.confirmRunUndo(in: store) == nil)
        #expect(sent(writer) == ["-"])
    }

    @Test(.enabled(if: Golden.ready))
    func refusedThenConfirmedDropsTheCountShownOnce() async throws {
        let writer = refusing(edited)
        let (store, ask) = try await opened(writer)
        _ = try await ask.undo(undo, in: store)
        let done = try await ask.confirmRunUndo(in: store)
        #expect(done?.toast == "Undid sync for Example Bank, dropped 2 edits")
        #expect(ask.asked == nil)
        #expect(sent(writer) == ["-", #"{"dropEdits":2}"#])
        _ = try await ask.undo(undo, in: store)
        #expect(sent(writer).last == "-")
    }

    @Test(.enabled(if: Golden.ready))
    func aRefusalThatCannotBeForcedSendsNothingMore() async throws {
        let writer = refusing(blocked)
        let (store, ask) = try await opened(writer)
        _ = try await ask.undo(undo, in: store)
        #expect(ask.asked?.view.blockers.map(\.text) == ["Rule Cafe"])
        #expect(try await ask.confirmRunUndo(in: store) == nil)
        #expect(sent(writer) == ["-"])

        let busy = refusing(#"{"error":"A sync is running"}"#)
        let (other, plain) = try await opened(busy)
        #expect(try await plain.undo(undo, in: other)?.toast == "A sync is running")
        #expect(plain.asked == nil)
        #expect(try await plain.confirmRunUndo(in: other) == nil)
        #expect(sent(busy) == ["-"])
    }

    @Test(.enabled(if: Golden.ready))
    func aDoubleTapDropsEditsOnce() async throws {
        let writer = refusing(edited)
        let (store, ask) = try await opened(writer)
        _ = try await ask.undo(undo, in: store)
        async let one = ask.confirmRunUndo(in: store)
        async let two = ask.confirmRunUndo(in: store)
        let results = try await [one, two]
        #expect(results.compactMap { $0 }.count == 1)
        #expect(sent(writer) == ["-", #"{"dropEdits":2}"#])
    }
}
