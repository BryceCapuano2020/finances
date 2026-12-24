import Testing
@testable import FinancesKit

@MainActor
struct ReviewDoneTests {
    private func opened() async throws -> AppStore {
        let store = try makeStore()
        await store.load(demo: false)
        return store
    }

    @Test func confirmingEveryCardEndsOnTheDoneState() async throws {
        let store = try await opened()
        var place = ReviewPlace()
        var view = try #require(await store.view("review", place.params(nil)) as ReviewView?)
        var taken = place.took(view, asked: place.params(nil))
        #expect(taken)
        while let card = view.card {
            place.acted(at: try #require(view.cursor))
            try await store.patch([card.id], RowPatch(reviewed: true))
            let asked = place.params(view.visit)
            view = try #require(await store.view("review", asked) as ReviewView?)
            taken = place.took(view, asked: asked)
            #expect(taken)
        }
        #expect(view.done?.reviewed == 2)
        #expect(view.cursor == nil)
        #expect(!view.canNext)
    }

    @Test func aLoadThatStartedBeforeTheTapDoesNotKeepTheOldCard() async throws {
        let store = try await opened()
        var place = ReviewPlace()
        let first = try #require(await store.view("review", place.params(nil)) as ReviewView?)
        let taken = place.took(first, asked: place.params(nil))
        #expect(taken)
        let stale = place.params(first.visit)
        place.acted(at: 0)
        let kept = place.took(first, asked: stale)
        #expect(!kept)
        #expect(place.after == 0)
    }
}
