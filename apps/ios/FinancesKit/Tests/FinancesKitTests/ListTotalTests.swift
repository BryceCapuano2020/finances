import Testing
@testable import FinancesKit

@MainActor
struct ListTotalTests {
    private var cafe: TransactionsQuery {
        var query = TransactionsQuery()
        query.text = "cafe"
        return query
    }

    private func list(_ store: AppStore, _ answered: ListAnswer?) async -> TransactionsView? {
        await store.view("transactions", TransactionsParams(query: cafe, demo: store.demo, answered: answered))
    }

    @Test func theSampleAddsItsOwnRows() async throws {
        let store = try makeStore()
        await store.load(demo: true)
        var query = TransactionsQuery()
        query.direction = "in"
        let found: TransactionsView? = await store.view("transactions", TransactionsParams(query: query, demo: true))
        #expect(found?.listTotal?.label == "Received")
        #expect(found?.listTotal?.amount.text.hasPrefix("+$") == true)
        let all: TransactionsView? = await store.view("transactions", TransactionsParams(demo: true))
        #expect(all?.listTotal == nil)
        #expect(all?.listTotalPath == nil)
    }

    @Test func theServerAddsASearchOverEveryYear() async throws {
        let writer = PathWriter(answering: #"{"label":"spent","cents":123400}"#)
        let store = try makeStore(writer: writer)
        await store.load(demo: false)
        let asked = await list(store, nil)
        let path = try #require(asked?.listTotalPath)
        #expect(path == "api/transactions/total?text=cafe")
        #expect(asked?.listTotal == nil)
        let answered = await store.listTotal(path)
        #expect(writer.paths == [path])
        let shown = await list(store, answered)
        #expect(shown?.listTotal == ListFigure(label: "Spent", amount: Amount(text: "$1,234", tone: nil)))
    }

    @Test func anUnreachableServerShowsNoTotal() async throws {
        let store = try makeStore(writer: FakeWriter(failing: ApiError.offline))
        await store.load(demo: false)
        #expect(await store.listTotal("api/transactions/total?text=cafe") == nil)
    }
}
