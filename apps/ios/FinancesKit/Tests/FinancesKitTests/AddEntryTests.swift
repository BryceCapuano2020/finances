import Foundation
import Synchronization
import Testing
@testable import FinancesKit

@MainActor
struct AddEntryTests {
    private func filled() -> AddEntryModel {
        let model = AddEntryModel(seed: "11111111-2222-4333-8444-555555555555", at: 1_900_000_000_000)
        model.form.amount = "12.50"
        model.form.merchant = "Stall"
        model.form.account = "new:cash"
        return model
    }

    private func posted(_ writer: FakeWriter) -> [ApiRequest] {
        writer.sent.withLock { $0.filter { $0.method == .post } }
    }

    @Test(.enabled(if: Golden.ready))
    func postsTheEntryAndOffersUndo() async throws {
        let writer = FakeWriter()
        let store = try makeStore(writer: writer)
        await store.load(demo: false)
        let model = filled()
        #expect(await model.save(in: store))
        #expect(posted(writer).map(\.path) == ["api/transactions"])
        #expect(posted(writer).first?.body?.contains(#""amount_cents":-1250"#) == true)
        #expect(store.undoable?.label == "Added Stall")
    }

    @Test(.enabled(if: Golden.ready))
    func saveTappedTwiceSendsOnce() async throws {
        let writer = FakeWriter()
        let store = try makeStore(writer: writer)
        await store.load(demo: false)
        let model = filled()
        async let first = model.save(in: store)
        async let second = model.save(in: store)
        let saved = await [first, second]
        #expect(saved.filter { $0 }.count == 1)
        #expect(posted(writer).count == 1)
    }

    @Test(.enabled(if: Golden.ready))
    func aRefusalStaysOnTheFormAndTheNextTryKeepsTheId() async throws {
        let writer = FakeWriter(failing: ApiRefusal(status: 400, words: "add only to an open account made by hand"))
        let store = try makeStore(writer: writer)
        await store.load(demo: false)
        let model = filled()
        #expect(await !model.save(in: store))
        #expect(model.error == "add only to an open account made by hand")
        #expect(!model.busy)
        #expect(await !model.save(in: store))
        let bodies = posted(writer).compactMap(\.body)
        #expect(bodies.count == 2)
        #expect(bodies.first == bodies.last)
    }

    @Test(.enabled(if: Golden.ready))
    func saysOfflineWhenItCannotReachTheServer() async throws {
        let store = try makeStore(writer: FakeWriter(failing: ApiError.offline))
        await store.load(demo: false)
        let model = filled()
        #expect(await !model.save(in: store))
        #expect(model.error == "Offline")
    }

    @Test(.enabled(if: Golden.ready))
    func saysWhatIsMissingAndSendsNothing() async throws {
        let writer = FakeWriter()
        let store = try makeStore(writer: writer)
        await store.load(demo: false)
        let model = filled()
        model.form.merchant = ""
        #expect(await !model.save(in: store))
        #expect(model.error == "Enter a merchant")
        #expect(writer.sent.withLock { $0.isEmpty })
    }

    @Test(.enabled(if: Golden.ready))
    func pinsTheDateAndAccountItFirstShows() async throws {
        let store = try makeStore()
        await store.load(demo: true)
        let model = AddEntryModel()
        let first: AddEntryView = try #require(await store.view("addEntry", model.form))
        model.pin(first)
        #expect(model.form.date == first.date)
        #expect(model.form.account == first.account)
        model.form.account = "new:other"
        model.pin(first)
        #expect(model.form.account == "new:other")
    }

    @Test(.enabled(if: Golden.ready))
    func demoAddsToThePhoneOnly() async throws {
        let writer = FakeWriter()
        let store = try makeStore(writer: writer)
        await store.load(demo: true)
        #expect(await filled().save(in: store))
        #expect(store.undoable?.label == "Added Stall")
        #expect(writer.sent.withLock { $0.isEmpty })
    }
}
