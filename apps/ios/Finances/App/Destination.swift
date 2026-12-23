import FinancesKit
import SwiftUI

enum Destination: Hashable {
    case transaction(String)
    case account(String)
    case category(String)
    case rule(String)
    case connectionActivity(String)
    case categories, rules, connections, signIn
    case activity, display, agents, data
}

struct DestinationView: View {
    let destination: Destination

    var body: some View {
        switch destination {
        case .transaction(let id): TransactionDetailScreen(id: id)
        case .account(let id): AccountDetailScreen(id: id)
        case .category(let id): CategoryDetailScreen(id: id)
        case .rule(let id): RuleDetailScreen(id: id)
        case .categories: CategoriesScreen()
        case .rules: RulesScreen()
        case .connections: ConnectionsScreen()
        case .signIn: SignInScreen()
        case .activity: ActivityScreen()
        case .connectionActivity(let id): ActivityScreen(connection: id)
        case .display: DisplayScreen()
        case .agents: AgentsScreen()
        case .data: DataScreen()
        }
    }
}

extension View {
    func destinations() -> some View {
        navigationDestination(for: Destination.self) { DestinationView(destination: $0) }
    }
}
