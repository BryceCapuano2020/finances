import Foundation
import Testing
@testable import FinancesKit

private struct NoAnswer: HTTPTransport {
    func data(for request: URLRequest) async throws -> (Data, URLResponse) {
        throw URLError(.secureConnectionFailed)
    }
}

private let typed = Credentials(
    baseURL: URL(string: "https://finances.example.test")!, clientId: "typed-id.access", clientSecret: "typed-secret"
)

@MainActor
struct SignInTests {
    let keys = MemoryCredentialStore()
    let snapshots = FakeSnapshots()

    private func store(_ transport: HTTPTransport) throws -> AppStore {
        AppStore(
            logic: try Shared.logic(), credentials: keys, snapshots: snapshots,
            writer: ApiClient(credentials: keys, transport: transport)
        )
    }

    @Test func aKeyTheServerAcceptsIsSaved() async throws {
        let transport = FakeTransport()
        let store = try store(transport)
        #expect(!store.signedIn)
        #expect(await store.signIn(typed) == nil)
        #expect(try keys.load() == typed)
        #expect(store.signedIn)
        let asked = try #require(transport.requests.withLock { $0.first })
        #expect(asked.url?.path == "/api/sync-status")
        #expect(asked.value(forHTTPHeaderField: "CF-Access-Client-Secret") == "typed-secret")
        #expect(!asked.httpShouldHandleCookies)
    }

    @Test(arguments: [(401, "application/json"), (403, "application/json"), (200, "text/html; charset=utf-8")])
    func aWrongKeyNeverReplacesAWorkingOne(status: Int, contentType: String) async throws {
        try keys.save(sampleCredentials)
        let store = try store(FakeTransport(status: status, contentType: contentType))
        #expect(await store.signIn(typed) == "Wrong key")
        #expect(try keys.load() == sampleCredentials)
    }

    @Test func noAnswerSavesNothing() async throws {
        let store = try store(NoAnswer())
        #expect(await store.signIn(typed) == "Cannot reach the server")
        #expect(try keys.load() == nil)
        #expect(!store.signedIn)
    }

    @Test func anotherAnswerNamesItsStatus() async throws {
        let store = try store(FakeTransport(status: 500))
        #expect(await store.signIn(typed) == "The server answered 500")
        #expect(try keys.load() == nil)
    }

    @Test func signingInLeavesDemoAndReadsTheDataOnce() async throws {
        let store = try store(FakeTransport())
        await store.show(demo: true)
        #expect(await store.signIn(typed) == nil)
        await store.show(demo: false)
        #expect(!store.demo)
        #expect(store.hasData)
        #expect(snapshots.days.withLock { $0.count } == 1)
    }

    @Test func signingOutEndsIt() async throws {
        try keys.save(sampleCredentials)
        let store = try store(FakeTransport())
        #expect(store.signedIn)
        await store.signOut()
        #expect(!store.signedIn)
    }

    @Test func serverPagesReadOnlyOnceALoadHasSettled() async throws {
        try keys.save(sampleCredentials)
        let store = try store(FakeTransport())
        #expect(store.settled == nil)
        await store.show(demo: false)
        #expect(store.settled == store.revision)
    }
}
