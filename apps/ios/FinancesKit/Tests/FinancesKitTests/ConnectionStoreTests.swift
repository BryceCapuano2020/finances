import Foundation
import Synchronization
import Testing
@testable import FinancesKit

final class ScriptedWriter: ApiWriter, ApiReplying {
    let sent = Mutex<[String]>([])
    let bodies = Mutex<[String]>([])
    let script: @Sendable (ApiRequest, Int) -> ApiReply

    init(_ script: @escaping @Sendable (ApiRequest, Int) -> ApiReply) { self.script = script }

    func reply(to request: ApiRequest) async throws -> ApiReply {
        let line = "\(request.method.rawValue) \(request.path)"
        bodies.withLock { $0.append(request.body ?? "-") }
        let before = sent.withLock { list in
            defer { list.append(line) }
            return list.count { $0 == line }
        }
        return script(request, before)
    }

    func send(_ request: ApiRequest) async throws -> Data {
        let answer = try await reply(to: request)
        guard answer.ok else { throw ApiError.status(answer.status) }
        return Data(answer.body.utf8)
    }
}

private let pair = #"[{"keepId":"a","removeId":"b"}]"#

private func ok(_ body: String = "{}") -> ApiReply { ApiReply(status: 200, body: body) }

@MainActor
struct ConnectionStoreTests {
    @Test(.enabled(if: Golden.ready))
    func aRefusedMergeShowsTheServersWords() async throws {
        let writer = ScriptedWriter { _, _ in ApiReply(status: 409, body: #"{"error":"Bank is syncing"}"#) }
        let store = try makeStore(writer: writer)
        await store.load(demo: false)
        await #expect(throws: (any Error).self) { try await store.mergeDuplicates(pair) }
        #expect(store.sync == .failed("Bank is syncing"))
    }

    @Test(.enabled(if: Golden.ready))
    func undoingAMergeSaysWhatWasSkipped() async throws {
        let writer = ScriptedWriter { request, _ in
            request.path == "api/duplicates/merge"
                ? ok(#"{"changeId":"c9"}"#)
                : ok(#"{"skipped":[{"label":"Corner Market","entityId":"t1"},{"entityId":"t2"}]}"#)
        }
        let store = try makeStore(writer: writer)
        await store.load(demo: false)
        try await store.mergeDuplicates(pair)
        #expect(store.notice == nil)
        try await store.undo()
        #expect(store.notice == "Skipped Corner Market, t2, changed since")
    }

    @Test(.enabled(if: Golden.ready))
    func refreshWaitsOutASyncAlreadyRunning() async throws {
        let writer = ScriptedWriter { request, before in
            switch request.path {
            case "api/plaid/sync": ok(#"{"status":"running"}"#)
            default: ok(#"{"items":[],"syncing":\#(before == 0)}"#)
            }
        }
        let store = try makeStore(writer: writer)
        await store.load(demo: false)
        #expect(await store.syncBanks(pause: .zero) == nil)
        #expect(writer.sent.withLock { $0 } == ["POST api/plaid/sync", "GET api/plaid/items", "GET api/plaid/items"])
    }

    @Test(.enabled(if: Golden.ready))
    func refreshStopsWaitingWhenThePageCloses() async throws {
        let writer = ScriptedWriter { _, _ in ok(#"{"status":"running"}"#) }
        let store = try makeStore(writer: writer)
        await store.load(demo: false)
        let refresh = Task { await store.syncBanks(pause: .seconds(60)) }
        while writer.sent.withLock({ $0.isEmpty }) { await Task.yield() }
        refresh.cancel()
        #expect(await refresh.value == nil)
        #expect(writer.sent.withLock { $0 } == ["POST api/plaid/sync"])
    }

    @Test func aBankSyncMayTakeAsLongAsWebAllows() throws {
        let client = ApiClient(credentials: MemoryCredentialStore(sampleCredentials))
        let url = sampleCredentials.baseURL
        let sync = ApiRequest(method: .post, path: "api/plaid/sync", body: "{}")
        let other = ApiRequest(method: .post, path: "api/duplicates/merge", body: "{}")
        #expect(client.urlRequest(url, sync, signedBy: sampleCredentials).timeoutInterval == 300)
        #expect(client.urlRequest(url, other, signedBy: sampleCredentials).timeoutInterval == 20)
    }
}

struct ExportFolderTests {
    private let folder = ExportFolder(
        root: URL.temporaryDirectory.appending(path: UUID().uuidString, directoryHint: .isDirectory)
    )

    private var exists: Bool { FileManager.default.fileExists(atPath: folder.root.path) }

    @Test func keepsOneFileUntilCleared() async throws {
        let url = try await folder.save("a.csv") { Data("x".utf8) }
        #expect(url.map { FileManager.default.fileExists(atPath: $0.path) } == true)
        folder.clear()
        #expect(!exists)
    }

    @Test func writesNothingOnceTheDownloadIsNoLongerWanted() async throws {
        let folder = folder
        let export = Task {
            try await folder.save("a.json") {
                withUnsafeCurrentTask { $0?.cancel() }
                return Data("x".utf8)
            }
        }
        #expect(try await export.value == nil)
        #expect(!exists)
    }

    @Test func aCancelledDownloadThatThrowsIsNotAFailure() async throws {
        let folder = folder
        let export = Task {
            try await folder.save("a.json") {
                withUnsafeCurrentTask { $0?.cancel() }
                throw CancellationError()
            }
        }
        #expect(try await export.value == nil)
    }

    @MainActor
    @Test(.enabled(if: Golden.ready))
    func startingTheAppDeletesALeftoverExport() async throws {
        _ = try await folder.save("a.json") { Data("x".utf8) }
        _ = AppStore(
            logic: try Shared.logic(), credentials: MemoryCredentialStore(sampleCredentials),
            snapshots: FakeSnapshots(), writer: FakeWriter(), exports: folder
        )
        #expect(!exists)
    }
}
