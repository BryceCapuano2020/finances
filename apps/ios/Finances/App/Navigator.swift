import FinancesKit
import Foundation
import Observation

@MainActor
@Observable
final class Navigator {
    var tab = AppTab.spending
    var spendingPage = SpendingPage.overview
    var selecting: String?
    var paths: [AppTab: [Destination]] = [:]
    var transactionsRequest: TransactionsRequest?
    private var launch: LaunchOptions?

    init(launch: LaunchOptions) {
        self.launch = launch
        tab = launch.tab ?? .spending
        spendingPage = launch.page.flatMap(SpendingPage.init) ?? .overview
        if tab == .settings, let page = launch.page.flatMap(Self.settingsPage) { paths[.settings] = [page] }
    }

    func openLaunchRow(in store: AppStore) async {
        #if DEBUG
        if launch != nil, let target = Destination(defaults: .standard) {
            launch = nil
            paths[tab, default: []].append(target)
            return
        }
        #endif
        guard let launch, launch.opensFirstRow else { return }
        self.launch = nil
        let first: FirstRowView? = await store.view("firstRow", PageParams(launch.page ?? tab.rawValue))
        guard let destination = first.flatMap(Destination.init) else { return }
        paths[tab, default: []].append(destination)
    }

    func openTransactions(group: String, from: String, to: String) {
        var query = TransactionsQuery()
        query.from = from
        query.to = to
        transactionsRequest = TransactionsRequest(group: group, query: query)
        spendingPage = .transactions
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
        case "activity": .activity
        case "display": .display
        case "agents": .agents
        case "data": .data
        default: nil
        }
    }
}

extension Destination {
    init?(defaults: UserDefaults) {
        if let id = defaults.string(forKey: "category") {
            self = .category(id)
        } else if let name = defaults.string(forKey: "merchant") {
            self = .merchant(name)
        } else if let name = defaults.string(forKey: "person") {
            self = .person(name)
        } else if let rule = defaults.string(forKey: "rulePage") {
            self = .rule(rule)
        } else {
            return nil
        }
    }

    init?(_ row: FirstRowView) {
        guard let id = row.id else { return nil }
        switch row.kind {
        case "transaction": self = .transaction(id)
        case "category": self = .category(id)
        case "account": self = .account(id)
        case "rule": self = .rule(id)
        default: return nil
        }
    }
}

struct TransactionsRequest {
    let group: String
    let query: TransactionsQuery
}
