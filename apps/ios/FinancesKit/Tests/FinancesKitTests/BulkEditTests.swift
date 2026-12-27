import Foundation
import Testing
@testable import FinancesKit

private let tagged = snapshotText(extra: #","tags":[{"id":"g1","name":"Trip"}]"#)

private let picks = TransactionPicksView(
    ids: ["t1", "t2", "t3"], splits: ["t1"], all: true, limit: 500, full: "500 is the most at once"
)

struct RowPickTests {
    @Test func picksThatAreNoLongerShownAreDropped() {
        #expect(picks.kept(["t2", "gone"]) == ["t2"])
        #expect(picks.chosen(["t3", "t1", "gone"]) == ["t1", "t3"])
    }

    @Test func selectAllWaitsForTheOlderRows() {
        #expect(picks.offersAll(olderDone: true))
        #expect(!picks.offersAll(olderDone: false))
    }

    @Test func onlySplitRowsHaveNoCategoryToSet() {
        #expect(picks.allSplit(["t1"]))
        #expect(!picks.allSplit(["t1", "t2"]))
        #expect(!picks.allSplit([]))
    }
}

private func ok(_ body: String) -> ApiReply { ApiReply(status: 200, body: body) }

@MainActor
struct BulkEditTests {
    @Test(.enabled(if: Golden.ready))
    func aTagOnSeveralRowsIsOneWriteAndOneUndo() async throws {
        let writer = ScriptedWriter { request, _ in
            request.path == "api/transactions" ? ok(#"{"changeId":"c1"}"#) : ok(#"{"skipped":[]}"#)
        }
        let store = try makeStore(snapshots: FakeSnapshots(fresh: .success(tagged)), writer: writer)
        await store.load(demo: false)
        try await store.tagRows(["t1", "t2"], "g1")
        #expect(store.undoable?.label == "Tagged 2 #Trip")
        try await store.undo()
        #expect(store.notice == nil)
    }

    @Test(.enabled(if: Golden.ready))
    func anUndoRefusedForManyRowsSaysHowManyAndReadsAgain() async throws {
        let left = (1...3).map { #"{"label":"Market","entityId":"t\#($0)"}"# }.joined(separator: ",")
        let writer = ScriptedWriter { request, _ in
            request.path == "api/transactions" ? ok(#"{"changeId":"c1"}"#) : ok(#"{"skipped":[\#(left)]}"#)
        }
        let snapshots = FakeSnapshots(fresh: .success(tagged))
        let store = try makeStore(snapshots: snapshots, writer: writer)
        await store.load(demo: false)
        try await store.tagRows(["t1", "t2"], "g1")
        try await store.undo()
        #expect(store.notice == "Not undone for 3, changed since")
        #expect(snapshots.days.withLock { $0.count } == 2)
    }

    @Test(.enabled(if: Golden.ready))
    func rowsTheServerSkippedChangeTheUndoNotice() async throws {
        let writer = ScriptedWriter { _, _ in ok(#"{"changeId":"c1","skipped":[{"id":"t2"}]}"#) }
        let store = try makeStore(writer: writer)
        await store.load(demo: false)
        try await store.patchRows(["t1", "t2"], RowPatch(categoryId: .some(nil)))
        #expect(store.undoable?.label == "Moved 1, skipped 1 split transaction")
    }
}
