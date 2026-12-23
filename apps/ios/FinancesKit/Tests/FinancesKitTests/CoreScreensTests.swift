import Foundation
import Testing
@testable import FinancesKit

@Suite(.enabled(if: Golden.ready, "packages/bridge golden files and bundle are not built yet"))
struct CoreScreensTests {
    func demo() async throws -> (SharedLogic, Demo, RoomFigures, Period) {
        let logic = try SharedLogic(script: String(contentsOf: Golden.bundle, encoding: .utf8))
        let demo = try await logic.demo()
        let rooms = try await logic.rooms(snapshot: demo.snapshot, today: demo.today)
        let month = try await CorePeriods(logic: logic).periodOf(.month, demo.today)
        return (logic, demo, rooms, month)
    }

    @Test func periodsRunThroughTheBundle() async throws {
        let (logic, demo, _, month) = try await demo()
        let periods = CorePeriods(logic: logic)
        let limits = try await periods.limits(demo.snapshot, today: demo.today)
        #expect(month.contains(demo.today))
        #expect(try await periods.stepAllowed(month, by: -1, within: limits))
        #expect(try await periods.shift(month, by: -1).end < month.start)
        #expect(try await periods.clamp(month, to: limits) == month)
    }

    @Test func reviewQueueMatchesTheRooms() async throws {
        let (logic, demo, rooms, _) = try await demo()
        let queue = try await logic.reviewQueue(demo.snapshot)
        #expect(queue.count == rooms.review.count)
        #expect(!queue.isEmpty)
    }

    @Test func listsTheShownPeriodNewestFirst() async throws {
        let (logic, demo, _, month) = try await demo()
        let rows = try await logic.transactions(demo.snapshot, in: month)
        #expect(!rows.isEmpty)
        #expect(rows.allSatisfy { month.contains($0.date) })
        #expect(rows.map(\.date) == rows.map(\.date).sorted(by: >))
    }

    @Test func budgetSectionsCarryCorePlans() async throws {
        let (logic, demo, _, month) = try await demo()
        let sections = try await logic.budgetSections(demo.snapshot, period: month, today: demo.today)
        #expect(sections.flatMap(\.rows).contains { $0.planCents > 0 })
    }

    @Test func overviewIsDisplayText() async throws {
        let (logic, demo, _, month) = try await demo()
        let view = try await logic.overview(demo.snapshot, period: month, today: demo.today)
        #expect(view.spent.hasPrefix("$"))
        #expect(view.flexible?.ofLabel?.hasPrefix("of $") == true)
    }

    @Test func debtBalancesHaveNoMinusAsOnWeb() async throws {
        let (logic, demo, _, _) = try await demo()
        var card = try #require(demo.snapshot.accounts.first { $0.type == .credit && $0.balanceCents < 0 })
        #expect(try await logic.balanceText(card).hasPrefix("$"))
        card.type = .cash
        #expect(try await logic.balanceText(card).hasPrefix("-$"))
    }

    @Test func wealthLeavesOutImportedTotals() async throws {
        let (logic, demo, _, _) = try await demo()
        var total = demo.snapshot.accounts[0]
        total.id = "monarch:history-total"
        total.type = .other
        #expect(try await logic.listedAccounts(demo.snapshot.accounts + [total]).contains { $0.id == total.id } == false)
    }
}
