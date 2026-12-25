import FinancesKit
import SwiftUI

struct RootView: View {
    @Environment(AppStore.self) private var store
    @Environment(PeriodState.self) private var periods
    @Environment(Navigator.self) private var navigator
    @Environment(\.scenePhase) private var phase
    @AppStorage("demo") private var demo = false
    @State private var toReview = 0
    @State private var accent: AccentColors?
    @State private var preferred = launchState("prefer")

    var body: some View {
        @Bindable var navigator = navigator
        TabView(selection: $navigator.tab) {
            ForEach(AppTab.allCases) { tab in
                Tab(tab.title, systemImage: tab.symbol, value: tab) {
                    PageStack(path: navigator.path(tab)) {
                        TabRoot(tab: tab, demo: $demo)
                    }
                }
                .badge(tab == .review ? toReview : 0)
            }
        }
        .overlay(alignment: .bottom) { UndoToast() }
        .environment(\.accent, accent)
        .task(id: demo) { await store.show(demo: demo) }
        .onChange(of: phase) {
            if phase == .background { sendHeld() }
            if phase == .active { Task { await store.returned() } }
        }
        .task(id: store.revision) { await showData() }
    }

    private func sendHeld() {
        let task = UIApplication.shared.beginBackgroundTask()
        let sending = store.flush()
        Task {
            await sending?.value
            UIApplication.shared.endBackgroundTask(task)
        }
    }

    private func showData() async {
        accent = await store.view("accent")
        let count: ReviewCountView? = await store.view("reviewCount")
        toReview = count?.count ?? 0
        guard store.hasData else { return }
        if let asked = preferred {
            preferred = nil
            await store.prefer(asked)
        }
        try? await periods.reset(today: store.today)
        await navigator.openLaunchRow(in: store)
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
