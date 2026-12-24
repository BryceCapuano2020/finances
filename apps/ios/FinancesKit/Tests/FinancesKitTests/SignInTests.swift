import Foundation
import Synchronization
import Testing
@testable import FinancesKit

private final class HeldCheck: HTTPTransport {
    let open = Mutex(false)
    let asked = Mutex(false)

    func data(for request: URLRequest) async throws -> (Data, URLResponse) {
        if request.value(forHTTPHeaderField: "CF-Access-Client-Id") == typed.clientId {
            asked.withLock { $0 = true }
            while !open.withLock({ $0 }) { await Task.yield() }
        }
        return try await FakeTransport().data(for: request)
    }

    func untilAsked() async {
        while !asked.withLock({ $0 }) { await Task.yield() }
    }
}

private struct NoAnswer: HTTPTransport {
    func data(for request: URLRequest) async throws -> (Data, URLResponse) {
        throw URLError(.secureConnectionFailed)
    }
}

private let typed = Credentials(
    baseURL: URL(string: "https://finances.example.test")!, clientId: "typed-id.access", clientSecret: "typed-secret"
)

private let other = Credentials(
    baseURL: URL(string: "https://other.example.test")!, clientId: "other-id.access", clientSecret: "other-secret"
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

    @Test func signingOutDuringACheckStaysSignedOut() async throws {
        try keys.save(sampleCredentials)
        let gate = HeldCheck()
        let store = try store(gate)
        async let slow = store.signIn(typed)
        await gate.untilAsked()
        await store.signOut()
        gate.open.withLock { $0 = true }
        _ = await slow
        #expect(try keys.load() == nil)
        #expect(!store.signedIn)
    }

    @Test func aSlowCheckNeverOverwritesALaterOne() async throws {
        let gate = HeldCheck()
        let store = try store(gate)
        async let slow = store.signIn(typed)
        await gate.untilAsked()
        #expect(await store.signIn(sampleCredentials) == nil)
        gate.open.withLock { $0 = true }
        _ = await slow
        #expect(try keys.load() == sampleCredentials)
    }

    @Test(arguments: [404, 502, 503])
    func anErrorPageIsNotAWrongKey(status: Int) async throws {
        let store = try store(FakeTransport(status: status, contentType: "text/html"))
        #expect(await store.signIn(typed) == "The server answered \(status)")
    }

    @Test func demoEndsAsSoonAsTheKeyIsAcceptedAndStillReadsOnce() async throws {
        let store = try store(FakeTransport())
        await store.show(demo: true)
        var follow: Task<Void, Never>?
        _ = await store.signIn(typed) {
            #expect(snapshots.days.withLock { $0.isEmpty })
            follow = Task { await store.show(demo: false) }
        }
        await follow?.value
        #expect(follow != nil)
        #expect(snapshots.days.withLock { $0.count } == 1)
    }

    @Test func aHeldDeleteGoesToTheServerItWasMadeOn() async throws {
        try keys.save(sampleCredentials)
        let transport = FakeTransport()
        let store = try store(transport)
        await store.show(demo: false)
        try await store.delete("t1")
        _ = await store.signIn(other)
        let deleted = transport.requests.withLock { $0.first { $0.httpMethod == "DELETE" } }
        #expect(deleted?.url?.host() == sampleCredentials.baseURL.host())
    }

    @Test func anotherServerNeverShowsTheOldData() async throws {
        try keys.save(sampleCredentials)
        let offline = FakeSnapshots(cached: nil, fresh: .success(snapshotText()))
        let store = AppStore(
            logic: try Shared.logic(), credentials: keys, snapshots: offline,
            writer: ApiClient(credentials: keys, transport: FakeTransport())
        )
        await store.show(demo: false)
        offline.fresh.withLock { $0 = .failure(.offline) }
        _ = await store.signIn(other)
        #expect(!store.hasData)
        #expect(offline.cleared.withLock { $0 })
    }
}
