import Testing
@testable import FinancesKit

@MainActor
struct SearchReasonTests {
    @Test func aRowFoundInTheBanksTextSaysWhy() async throws {
        let store = try makeStore()
        await store.load(demo: true)
        var query = TransactionsQuery()
        query.text = "payment"
        let list: TransactionsView? = await store.view("transactions", TransactionsParams(query: query))
        let hit = list?.groups.flatMap(\.rows).compactMap(\.hit).first
        #expect(hit?.match.lowercased() == "payment")
        #expect(hit?.after.isEmpty == false)
    }
}
