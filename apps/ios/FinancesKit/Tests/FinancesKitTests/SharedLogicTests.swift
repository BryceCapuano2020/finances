import Foundation
import Testing
@testable import FinancesKit

struct SharedLogicTests {
    @Test func reportsVersion() async throws {
        #expect(try await Stub.logic().version() == "stub")
    }

    @Test func todayIsAnIsoDate() async throws {
        let today = try await Stub.logic().today(timeZone: "America/New_York")
        #expect(today.wholeMatch(of: /\d{4}-\d{2}-\d{2}/) != nil)
    }

    @Test func demoDecodesIntoSnapshot() async throws {
        let demo = try await Stub.logic().demo()
        #expect(demo.today == "2030-01-15")
        #expect(demo.snapshot.accounts.count == 2)
        #expect(demo.snapshot.transactions[1].categoryId == nil)
    }

    @Test func roomsRunOnTheSnapshot() async throws {
        let logic = try Stub.logic()
        let demo = try await logic.demo()
        let rooms = try await logic.rooms(snapshot: demo.snapshot, today: demo.today)
        #expect(rooms.spending.spentCents == 5750)
        #expect(rooms.spending.heat == [0, 1, 4])
        #expect(rooms.review.count == 1)
        #expect(rooms.wealth.netWorthCents == 210_000)
    }

    @Test func formatsEachStyle() async throws {
        let logic = try Stub.logic()
        #expect(try await logic.format(cents: 123_456, style: .dollars) == "$1,235")
        #expect(try await logic.format(cents: 123_456, style: .cents) == "$1,234.56")
        #expect(try await logic.format(cents: 500, style: .signed) == "+$5")
    }

    @Test func balancesKeepTheirMinus() async throws {
        #expect(try await Stub.logic().format(cents: -500, style: .balance) == "-$5")
    }

    @Test func surfacesErrorsFromTheBundle() async throws {
        await #expect(throws: SharedLogicError.failed("Unknown method: nope")) {
            _ = try await Stub.logic().call("nope", input: "{}")
        }
    }

    @Test func refusesAScriptWithoutTheFacade() throws {
        #expect(throws: SharedLogicError.missingFacade) {
            _ = try SharedLogic(script: "globalThis.Other = {}")
        }
    }
}
