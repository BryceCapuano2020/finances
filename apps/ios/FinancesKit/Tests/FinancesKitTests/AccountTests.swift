import Foundation
import Testing
@testable import FinancesKit

@MainActor
struct AccountTests {
    private func store(_ writer: ReplyWriter, fresh: String = snapshotText()) async throws -> AppStore {
        let store = try makeStore(snapshots: FakeSnapshots(fresh: .success(fresh)), writer: writer)
        await store.load(demo: false)
        return store
    }

    private func wealth(_ store: AppStore) async throws -> WealthView {
        let view: WealthView? = await store.view("wealth", WealthParams(range: "1Y", investmentRange: "1Y", showHidden: true, demo: false))
        return try #require(view)
    }

    private func folder() -> URL {
        URL.temporaryDirectory.appending(path: "side-\(UUID().uuidString)")
    }

    @Test(.enabled(if: Golden.ready)) func aRenameShowsAtOnceAndUndoSendsTheOldName() async throws {
        let writer = ReplyWriter()
        let store = try await store(writer)
        try await store.renameAccount("a1", "Bills")
        #expect(try await wealth(store).groups[0].rows[0].name == "Bills")
        #expect(store.undoable?.label == "Renamed")
        try await store.undo()
        #expect(try await wealth(store).groups[0].rows[0].name == "Everyday Checking")
        #expect(writer.lines == ["PATCH api/accounts/a1", "PATCH api/accounts/a1"])
    }

    @Test(.enabled(if: Golden.ready)) func aRefusedHideComesBack() async throws {
        let writer = ReplyWriter(failing: [1])
        let store = try await store(writer)
        await #expect(throws: ApiError.self) { try await store.hideAccount("a1", true) }
        #expect(try await wealth(store).hidden == nil)
        #expect(store.undoable == nil)
    }

    @Test(.enabled(if: Golden.ready)) func whatWasReadIsThereOnTheNextOfflineStart() async throws {
        let folder = folder()
        let store = try await store(ReplyWriter())
        let reads = try await wealth(store).reads
        let online = SideData(cache: SideCache(folder: folder, protection: []))
        await online.refresh(reads, from: store)
        #expect(online.texts["netWorth"] != nil)

        let offline = try await self.store(ReplyWriter(failing: Set(1...20)))
        let cold = SideData(cache: SideCache(folder: folder, protection: []))
        await cold.refresh(reads, from: offline)
        #expect(cold.texts == online.texts)
    }

    @Test(.enabled(if: Golden.ready)) func aFailedReadWithNothingKeptSaysSo() async throws {
        let store = try await store(ReplyWriter(failing: Set(1...20)))
        let side = SideData(cache: SideCache(folder: folder(), protection: []))
        await side.refresh(try await wealth(store).reads, from: store)
        #expect(side.texts["investmentsError"] == "Can't load")
        #expect(side.texts["netWorth"] == nil)
    }

    @Test(.enabled(if: Golden.ready)) func anotherRangeKeepsTheOldFiguresAndGoingBackDropsTheError() async throws {
        let store = try await store(ReplyWriter(failing: [2, 3]))
        let side = SideData(cache: SideCache(folder: folder(), protection: []))
        let year = SideRead(key: "investments", path: "api/a", file: "investments-1Y")
        let longer = SideRead(key: "investments", path: "api/b", file: "investments-3Y")
        await side.refresh([year], from: store)
        let first = side.texts["investments"]
        await side.refresh([longer], from: store)
        #expect(side.texts["investments"] == first)
        #expect(side.texts["investmentsError"] == "Can't load")
        await side.refresh([year], from: store)
        #expect(side.texts["investmentsError"] == nil)
    }

    @Test(.enabled(if: Golden.ready)) func whatOneSignInReadIsNotHandedToAnother() async throws {
        let store = try await store(ReplyWriter())
        let side = SideData(cache: SideCache(folder: folder(), protection: []))
        await side.refresh([SideRead(key: "banks", path: "api/a", file: "banks")], from: store)
        #expect(!side.texts(for: store).isEmpty)
        try store.save(Credentials(baseURL: URL(string: "https://other.example")!, clientId: "x", clientSecret: "y"))
        #expect(side.texts(for: store).isEmpty)
    }
}
