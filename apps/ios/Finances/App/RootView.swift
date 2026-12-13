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
                        TabRoot(tab: tab)
                            .toolbar { SettingsButton() }
                            .destinations()
                    }
                }
            }
        }
        .sheet(isPresented: $navigator.settingsShown, onDismiss: reload) {
            SettingsScreen(demo: $demo)
        }
        .overlay(alignment: .bottom) { UndoToast() }
        .task(id: demo) { await store.load(demo: demo) }
        .task(id: store.snapshot?.transactions.count) { await showSnapshot() }
    }

    private func reload() {
        Task { await store.load(demo: demo) }
    }

    private func showSnapshot() async {
        guard let snapshot = store.snapshot else { return }
        try? await periods.reset(snapshot: snapshot, today: store.today)
        navigator.openLaunchRow(in: snapshot)
    }
}

struct TabRoot: View {
    let tab: AppTab

    var body: some View {
        switch tab {
        case .spending: SpendingScreen()
        case .plan: PlanScreen()
        case .wealth: WealthScreen()
        case .review: ReviewScreen()
        }
    }
}

struct SettingsButton: View {
    @Environment(Navigator.self) private var navigator

    var body: some View {
        Button("Settings", systemImage: "gearshape") { navigator.settingsShown = true }
    }
}

extension Navigator {
    func path(_ tab: AppTab) -> Binding<[Destination]> {
        Binding(get: { self.paths[tab] ?? [] }, set: { self.paths[tab] = $0 })
    }
}
