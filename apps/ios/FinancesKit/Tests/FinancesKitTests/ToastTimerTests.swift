import Testing
@testable import FinancesKit

@MainActor
struct ToastTimerTests {
    private func store() async throws -> AppStore {
        let store = try makeStore()
        await store.load(demo: false)
        return store
    }

    @Test(.enabled(if: Golden.ready))
    func anOldTimerLeavesTheNextUndo() async throws {
        let store = try await store()
        try await store.review("t1", true)
        let old = try #require(store.undoable?.token)
        try await store.review("t2", true)
        let next = store.undoable
        store.dismissUndo(token: old)
        #expect(store.undoable == next)
        store.dismissUndo(token: try #require(next?.token))
        #expect(store.undoable == nil)
    }
}
