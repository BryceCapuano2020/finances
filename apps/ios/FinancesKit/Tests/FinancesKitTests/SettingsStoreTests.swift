import Foundation
import Testing
@testable import FinancesKit

@MainActor
struct SettingsStoreTests {
    @Test(.enabled(if: Golden.ready))
    func aDisplayToggleSendsThePreferenceAndOffersUndo() async throws {
        let writer = FakeWriter()
        let store = try makeStore(writer: writer)
        await store.load(demo: false)
        try await store.setDisplay("showCents", true)
        #expect(writer.sent.withLock { $0 } == [
            ApiRequest(method: .patch, path: "api/preferences", body: #"{"showCents":true}"#),
        ])
        #expect(store.undoable?.label == "Show cents on")
    }

    @Test(.enabled(if: Golden.ready))
    func theAccentIsSavedForTheAccountAndUndone() async throws {
        let writer = FakeWriter()
        let store = try makeStore(writer: writer)
        await store.load(demo: false)
        let gold: AccentColors? = await store.view("accent")
        try await store.setAccent("blue")
        let blue: AccentColors? = await store.view("accent")
        #expect(writer.sent.withLock { $0 } == [
            ApiRequest(method: .patch, path: "api/preferences", body: #"{"accent":"blue"}"#),
        ])
        #expect(store.undoable?.label == "Accent saved")
        #expect(blue != gold)
        try await store.undo()
        let back: AccentColors? = await store.view("accent")
        #expect(back == gold)
    }

    @Test(.enabled(if: Golden.ready))
    func demoAsksTheServerForNothing() async throws {
        let writer = FakeWriter()
        let store = try makeStore(writer: writer)
        await store.load(demo: true)
        #expect(try await store.fetch("api/connections") == nil)
        #expect(try await store.perform(patch("t1", true)) == nil)
        try await store.revokeAgent("c1")
        try await store.setAgentCap("c1", 10)
        #expect(writer.sent.withLock { $0.isEmpty })
    }

    @Test(.enabled(if: Golden.ready))
    func revokesAndCapsAsWebDoes() async throws {
        let writer = FakeWriter()
        let store = try makeStore(writer: writer)
        try await store.revokeAgent("c1")
        try await store.setAgentCap("c2", 10)
        #expect(writer.sent.withLock { $0 } == [
            ApiRequest(method: .delete, path: "api/connections/c1", body: nil),
            ApiRequest(method: .patch, path: "api/connections/c2", body: #"{"daily_row_cap":10}"#),
        ])
    }

    @Test(.enabled(if: Golden.ready))
    func aDirectRequestWaitsForTheHeldDelete() async throws {
        let writer = FakeWriter()
        let store = try makeStore(writer: writer)
        await store.load(demo: false)
        try await store.delete("t1")
        _ = try await store.perform(ApiRequest(method: .post, path: "api/changes/b1/undo", body: nil))
        #expect(writer.sent.withLock { $0.map(\.path) } == ["api/transactions", "api/changes/b1/undo"])
    }

    @Test(.enabled(if: Golden.ready))
    func aFailedReadKeepsTheLastAnswer() async throws {
        for failure in [ApiError.offline, .expired] {
            let store = try makeStore(writer: FakeWriter(failing: failure))
            #expect(await store.read("api/plaid/items", keeping: "[1]") == "[1]")
        }
    }

    @Test func readsARefusalWithItsStatus() async throws {
        let transport = FakeTransport(status: 409, body: Data(#"{"error":"Already undone"}"#.utf8))
        let client = ApiClient(credentials: MemoryCredentialStore(sampleCredentials), transport: transport)
        let reply = try await client.reply(to: ApiRequest(method: .post, path: "api/changes/b1/undo", body: nil))
        #expect(reply.status == 409)
        #expect(reply.message == "Already undone")
    }
}
