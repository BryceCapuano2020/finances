import Testing
@testable import FinancesKit

struct HoldingsTests {
    private func page(_ id: String, range: String = "1Y") async throws -> AccountPageView.Page {
        let logic = try Shared.logic()
        let demo = try await logic.demo()
        _ = try await logic.open(demo.text, today: demo.today)
        let view: AccountPageView = try await logic.view("account", AccountParams(id: id, returnsRange: range, demo: true))
        return try #require(view.account)
    }

    @Test(.enabled(if: Golden.ready)) func aHoldingKeepsSharesCostAndPortionBehindItsRow() async throws {
        let holdings = try await page("brokerage").holdings
        let first = try #require(holdings.first)
        #expect(first.chip?.arrow == "up")
        #expect(first.figures.map(\.label) == ["Shares", "Cost", "Gain", "Portion"])
        let unknown = try #require(holdings.first { $0.symbol == "VXUS" })
        #expect(unknown.chip?.value == "-")
        let loss = try #require(holdings.first { $0.symbol == "BND" })
        #expect(loss.figures.first { $0.label == "Gain" }?.arrow == "down")
        #expect(unknown.figures.map(\.label) == ["Shares", "Portion"])
    }

    @Test(.enabled(if: Golden.ready)) func returnsFollowTheChosenRange() async throws {
        let returns = try #require(try await page("brokerage", range: "3Y").returns)
        #expect(returns.ranges.first { $0.selected }?.value == "3Y")
        #expect(returns.figures.count == 4)
    }
}
