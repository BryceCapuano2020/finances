import FinancesKit
import SwiftUI

@main
struct FinancesApp: App {
    @State private var store: AppStore
    @State private var periods: PeriodState
    @State private var navigator = Navigator(launch: LaunchOptions(defaults: .standard))
    @State private var side = SideData()

    init() {
        guard let url = Bundle.main.url(forResource: "shared", withExtension: "js"),
              let script = try? String(contentsOf: url, encoding: .utf8),
              let logic = try? SharedLogic(script: script)
        else { fatalError("shared.js is missing from the app bundle. Build packages/bridge first.") }
        let credentials = KeychainCredentialStore()
        let api = ApiClient(credentials: credentials)
        _store = State(initialValue: AppStore(
            logic: logic, credentials: credentials, snapshots: SnapshotStore(source: api), writer: api
        ))
        _periods = State(initialValue: PeriodState(logic: CorePeriods(logic: logic)))
    }

    var body: some Scene {
        WindowGroup {
            RootView()
                .environment(store)
                .environment(periods)
                .environment(navigator)
                .environment(side)
                .tint(Color("Accent"))
        }
    }
}
