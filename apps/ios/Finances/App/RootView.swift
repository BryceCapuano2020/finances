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
    @State private var firstRun = FirstRunState()
    private let preview = UserDefaults.standard.string(forKey: "firstRun")

    private struct Reading: Hashable {
        let revision: Int
        let idle: Bool
    }

    var body: some View {
        @Bindable var navigator = navigator
        TabView(selection: $navigator.tab) {
            ForEach(AppTab.allCases) { tab in
                Tab(tab.title, systemImage: tab.symbol, value: tab) {
                    PageStack(path: navigator.path(tab)) {
                        TabRoot(tab: tab, firstRun: firstRun.view, demo: $demo)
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
            if phase == .active { Task { await comeBack() } }
        }
        .task(id: store.revision) { await showData() }
        .task(id: Reading(revision: store.revision, idle: store.sync == .idle)) {
            await firstRun.read(store, preview: preview)
        }
        .task(id: phase == .active && firstRun.checks(store)) {
            guard phase == .active, firstRun.checks(store) else { return }
            while !Task.isCancelled {
                try? await Task.sleep(for: .seconds(5))
                guard !Task.isCancelled else { return }
                await Task { await store.reload() }.value
            }
        }
    }

    private func comeBack() async {
        if firstRun.view == nil {
            await store.returned()
        } else {
            await store.reload()
        }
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
    let firstRun: FirstRunView?
    @Binding var demo: Bool

    var body: some View {
        if let firstRun, tab != .settings {
            FirstRunScreen(tab: tab, view: firstRun)
        } else {
            rooms
        }
    }

    @ViewBuilder
    private var rooms: some View {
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
