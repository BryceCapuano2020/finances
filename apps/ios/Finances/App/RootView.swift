import FinancesKit
import SwiftUI

struct RootView: View {
    @Environment(AppStore.self) private var store
    @Environment(PeriodState.self) private var periods
    @Environment(Navigator.self) private var navigator
    @AppStorage("demo") private var demo = false

    var body: some View {
        @Bindable var navigator = navigator
        TabView(selection: $navigator.tab) {
            ForEach(AppTab.allCases) { tab in
                Tab(tab.title, systemImage: tab.symbol, value: tab) {
                    NavigationStack(path: navigator.path(tab)) {
                        TabRoot(tab: tab, demo: $demo)
                            .destinations()
                    }
                }
            }
        }
        .overlay(alignment: .bottom) { UndoToast() }
        .task(id: demo) { await store.load(demo: demo) }
        .task(id: store.snapshot) { await showSnapshot() }
    }

    private func showSnapshot() async {
        guard let snapshot = store.snapshot else { return }
        try? await periods.reset(snapshot: snapshot, today: store.today)
        navigator.openLaunchRow(in: snapshot)
    }
}

struct TabRoot: View {
    let tab: AppTab
    @Binding var demo: Bool

    var body: some View {
        switch tab {
        case .spending: SpendingScreen()
        case .review: ReviewScreen()
        case .budget: BudgetScreen()
        case .wealth: WealthScreen()
        case .settings: SettingsScreen(demo: $demo)
        }
    }
}

extension Navigator {
    func path(_ tab: AppTab) -> Binding<[Destination]> {
        Binding(get: { self.paths[tab] ?? [] }, set: { self.paths[tab] = $0 })
    }
}
