import FinancesKit
import Observation

@MainActor
@Observable
final class Navigator {
    var tab = AppTab.spending
    var spendingPage = SpendingPage.overview
    var planPage = PlanPage.budget
    var paths: [AppTab: [Destination]] = [:]
    var settingsShown = false
    var settingsPath: [Destination] = []
    private var launch: LaunchOptions?

    init(launch: LaunchOptions) {
        self.launch = launch
        tab = launch.tab ?? .spending
        spendingPage = launch.page.flatMap(SpendingPage.init) ?? .overview
        planPage = launch.page.flatMap(PlanPage.init) ?? .budget
        settingsShown = launch.opensSettings
        if launch.opensSettings, let page = launch.page { settingsPath = Self.settingsPage(page).map { [$0] } ?? [] }
    }

    func openLaunchRow(in snapshot: Snapshot) {
        guard let launch, launch.opensFirstRow else { return }
        self.launch = nil
        guard let first = FirstRow.destination(page: launch.page ?? launch.screen.first ?? "", in: snapshot) else { return }
        if launch.opensSettings {
            settingsPath.append(first)
        } else {
            paths[tab, default: []].append(first)
        }
    }

    static func settingsPage(_ page: String) -> Destination? {
        switch page {
        case "categories": .categories
        case "rules": .rules
        case "connections": .connections
        case "sign-in": .signIn
        default: nil
        }
    }
}

enum FirstRow {
    static func destination(page: String, in snapshot: Snapshot) -> Destination? {
        switch page {
        case "transactions", "overview", "spending": snapshot.transactions.first.map { .transaction($0.id) }
        case "review": snapshot.transactions.first { !$0.reviewed && !$0.pending }.map { .transaction($0.id) }
        case "budget", "plan", "categories": snapshot.categories.first { $0.kind == .expense }.map { .category($0.id) }
        case "goals": snapshot.goals.first.map { .goal($0.id) }
        case "wealth", "connections": snapshot.accounts.first.map { .account($0.id) }
        case "rules": snapshot.rules.first.map { .rule($0.id) }
        default: nil
        }
    }
}
