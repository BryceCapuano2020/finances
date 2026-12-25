import FinancesKit
import SwiftUI

enum Destination: Hashable {
    case transaction(String)
    case account(String)
    case category(String, month: String? = nil)
    case merchant(String, month: String? = nil)
    case person(String)
    case rule(String)
    case connectionActivity(String)
    case bill(id: String, month: String)
    case categories, rules, connections, signIn, schedule
    case activity, display, agents, data, performance
}

struct DestinationView: View {
    let destination: Destination

    var body: some View {
        switch destination {
        case .transaction(let id): TransactionDetailScreen(id: id)
        case .account(let id): AccountDetailScreen(id: id)
        case .category(let id, let month): CategoryScreen(id: id, openedMonth: month)
        case .merchant(let id, let month): MerchantScreen(id: id, month: month)
        case .person(let name): PersonScreen(id: name)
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
        case .performance: PerformanceScreen()
        case .schedule: ScheduleScreen()
        case .bill(let id, let month): BillScreen(id: id, month: month)
        }
    }
}

struct PageStack<Root: View>: View {
    var path: Binding<[Destination]>?
    @ViewBuilder let root: Root
    @State private var own: [Destination] = []

    var body: some View {
        let pages = path ?? $own
        NavigationStack(path: pages) {
            root.destinations()
        }
        .environment(\.push) { pages.wrappedValue.append($0) }
    }
}

extension View {
    fileprivate func destinations() -> some View {
        navigationDestination(for: Destination.self) { DestinationView(destination: $0) }
    }
}

extension EnvironmentValues {
    @Entry var push: (Destination) -> Void = { _ in }
    @Entry var inSheet = false
}
