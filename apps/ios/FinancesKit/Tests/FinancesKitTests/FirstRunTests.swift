import Foundation
import Testing
@testable import FinancesKit

private let nothing = """
{"asOf":"2030-01-15","accounts":[],"categories":[],"transactions":[],"budget":[],"recurring":[],"rules":[],"holdings":[]}
"""

private let linked = #"""
{"items":[{"itemId":"i1","institutionName":"Sample Bank","error":null,"createdAt":"2030-01-01T00:00:00Z",
"status":"preview","consentExpiresAt":null,"lastSyncedAt":null,"syncRequested":false,"historyReady":false,
"newAccounts":false}]}
"""#

private func banks(_ body: String) -> ScriptedWriter {
    ScriptedWriter { _, _ in ApiReply(status: 200, body: body) }
}

@MainActor
struct FirstRunTests {
    private func read(_ snapshot: String, _ writer: ApiWriter) async throws -> FirstRunState {
        let store = try makeStore(snapshots: FakeSnapshots(fresh: .success(snapshot)), writer: writer)
        await store.load(demo: false)
        let state = FirstRunState()
        await state.read(store)
        return state
    }

    @Test(.enabled(if: Golden.ready))
    func nothingAndNoBankIsAFirstRun() async throws {
        let state = try await read(nothing, banks(#"{"items":[]}"#))
        #expect(state.view?.state == "empty")
    }

    @Test(.enabled(if: Golden.ready))
    func aLinkedBankWithNothingYetIsNamed() async throws {
        let state = try await read(nothing, banks(linked))
        #expect(state.view?.bank?.name == "Sample Bank")
        #expect(state.view?.moving == true)
    }

    @Test(.enabled(if: Golden.ready))
    func aBankListThatCannotBeReadShowsNothing() async throws {
        let state = try await read(nothing, FakeWriter(failing: ApiError.offline))
        #expect(state.view == nil)
    }

    @Test(.enabled(if: Golden.ready))
    func dataNeverAsksForTheBanks() async throws {
        let writer = banks(#"{"items":[]}"#)
        let state = try await read(snapshotText(), writer)
        #expect(state.view == nil)
        #expect(writer.sent.withLock { $0.isEmpty })
    }

    @Test(.enabled(if: Golden.ready))
    func aCachedEmptyCopyShowsNothingWhileOffline() async throws {
        let writer = banks(#"{"items":[]}"#)
        let snapshots = FakeSnapshots(cached: nothing, fresh: .failure(ApiError.offline))
        let store = try makeStore(snapshots: snapshots, writer: writer)
        await store.load(demo: false)
        let state = FirstRunState()
        await state.read(store)
        #expect(state.view == nil)
        #expect(writer.sent.withLock { $0.isEmpty })
    }

    @Test(.enabled(if: Golden.ready))
    func itGoesAwayWhenDataArrives() async throws {
        let snapshots = FakeSnapshots(fresh: .success(nothing))
        let store = try makeStore(snapshots: snapshots, writer: banks(#"{"items":[]}"#))
        await store.load(demo: false)
        let state = FirstRunState()
        await state.read(store)
        #expect(state.view != nil)
        snapshots.fresh.withLock { $0 = .success(snapshotText()) }
        await store.reload()
        await state.read(store)
        #expect(state.view == nil)
    }

    @Test(.enabled(if: Golden.ready))
    func aFailedSyncStopsTheChecking() async throws {
        let snapshots = FakeSnapshots(fresh: .success(nothing))
        let store = try makeStore(snapshots: snapshots, writer: banks(linked))
        await store.load(demo: false)
        let state = FirstRunState()
        await state.read(store)
        #expect(state.checks(store))
        snapshots.fresh.withLock { $0 = .failure(.expired) }
        await store.reload()
        await state.read(store)
        #expect(state.view != nil)
        #expect(!state.checks(store))
    }
}
