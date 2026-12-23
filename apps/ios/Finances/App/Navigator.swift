import FinancesKit
import Observation

@MainActor
@Observable
final class Navigator {
    var tab = AppTab.spending
    var spendingPage = SpendingPage.overview
    var paths: [AppTab: [Destination]] = [:]
    private var launch: LaunchOptions?

    init(launch: LaunchOptions) {
        self.launch = launch
        tab = launch.tab ?? .spending
        spendingPage = launch.page.flatMap(SpendingPage.init) ?? .overview
        if tab == .settings, let page = launch.page.flatMap(Self.settingsPage) { paths[.settings] = [page] }
    }

    func openLaunchRow(in snapshot: Snapshot) {
        guard let launch, launch.opensFirstRow else { return }
        self.launch = nil
        guard let first = FirstRow.destination(page: launch.page ?? tab.rawValue, in: snapshot) else { return }
        paths[tab, default: []].append(first)
    }

    func openSignIn() {
        paths[.settings] = [.signIn]
        tab = .settings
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
        case "budget", "categories": snapshot.categories.first { $0.kind == .expense }.map { .category($0.id) }
        case "wealth", "connections": snapshot.accounts.first.map { .account($0.id) }
        case "rules": snapshot.rules.first.map { .rule($0.id) }
        default: nil
        }
    }
}
