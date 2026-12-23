import Testing
@testable import FinancesKit

struct SharedLogicTests {
    @Test func reportsVersion() async throws {
        #expect(try await Shared.logic().version() == "0.1.0")
    }

    @Test func todayIsAnIsoDate() async throws {
        let today = try await Shared.logic().today(timeZone: "America/New_York")
        #expect(today.wholeMatch(of: /\d{4}-\d{2}-\d{2}/) != nil)
    }

    @Test func surfacesErrorsFromTheBundle() async throws {
        await #expect(throws: SharedLogicError.failed("Not open")) {
            _ = try await Shared.logic().savedText()
        }
    }

    @Test func refusesAScriptWithoutTheFacade() {
        #expect(throws: SharedLogicError.missingFacade) {
            _ = try SharedLogic(script: "globalThis.Other = {}")
        }
    }
}
