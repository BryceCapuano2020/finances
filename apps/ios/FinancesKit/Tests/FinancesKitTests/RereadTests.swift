import Foundation
import Synchronization
import Testing
@testable import FinancesKit

final class ChangingWriter: ApiWriter {
    private let page: Mutex<String>

    init(_ page: String) { self.page = Mutex(page) }

    func change(to next: String) { page.withLock { $0 = next } }

    func send(_ request: ApiRequest) async throws -> Data {
        Data(page.withLock { $0 }.utf8)
    }
}

@MainActor
struct RereadTests {
    private func older(_ merchant: String) -> String {
        #"[{"id":"old","accountId":"a1","date":"2025-03-02","amountCents":-900,"merchant":"\#(merchant)","rawDescription":"X","categoryId":"c1","notes":"","pending":false,"reviewed":true}]"#
    }

    private func loaded() async throws -> (AppStore, ChangingWriter) {
        let writer = ChangingWriter(older("Bakery"))
        let store = try makeStore(writer: writer)
        await store.load(demo: false)
        _ = try await store.loadOlder(TransactionsQuery())
        writer.change(to: older("Renamed on the web"))
        return (store, writer)
    }

    private func title(_ store: AppStore) async -> String? {
        let list: TransactionsView? = await store.view("transactions", TransactionsParams())
        return list?.groups.flatMap(\.rows).first { $0.id == "old" }?.title
    }

    @Test func aRefreshReadsOlderRowsAgain() async throws {
        let (store, _) = try await loaded()
        await store.load(demo: false)
        #expect(await title(store) == "Renamed on the web")
    }

    @Test func comingBackAfterFiveMinutesReadsAgain() async throws {
        let (store, _) = try await loaded()
        let read = try #require(store.readAt)
        try await Task.sleep(for: .seconds(5))
        await store.returned(at: read + .seconds(299))
        #expect(await title(store) == "Bakery")
        await store.returned(at: read + .seconds(301))
        #expect(await title(store) == "Renamed on the web")
    }
}
