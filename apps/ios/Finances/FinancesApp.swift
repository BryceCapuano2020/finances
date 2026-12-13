import FinancesKit
import SwiftUI

@main
struct FinancesApp: App {
    @State private var model = RoomsModel.live()

    var body: some Scene {
        WindowGroup {
            RoomsView(model: model)
                .tint(.purple)
        }
    }
}

extension RoomsModel {
    static func live() -> RoomsModel {
        guard let url = Bundle.main.url(forResource: "shared", withExtension: "js"),
              let script = try? String(contentsOf: url, encoding: .utf8),
              let logic = try? SharedLogic(script: script)
        else { fatalError("shared.js is missing from the app bundle. Build packages/bridge first.") }
        let credentials = KeychainCredentialStore()
        let snapshots = SnapshotStore(source: ApiClient(credentials: credentials))
        return RoomsModel(logic: logic, credentials: credentials, snapshots: snapshots)
    }
}
