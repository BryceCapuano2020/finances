import FinancesKit
import SwiftUI

struct SyncSection: View {
    @Environment(AppStore.self) private var store
    @Environment(Navigator.self) private var navigator

    var body: some View {
        switch store.sync {
        case .idle:
            EmptyView()
        case .syncing:
            Section { Label { Text("Syncing") } icon: { ProgressView() } }
        case .offline:
            Section { Label("Offline", systemImage: "wifi.slash").foregroundStyle(.secondary) }
        case .expired:
            Section { settingsButton("Access expired", symbol: "exclamationmark.triangle") }
        case .needsCredentials:
            Section { settingsButton("Add service token", symbol: "key") }
        case .failed(let message):
            Section { ErrorLine(text: message) }
        }
    }

    private func settingsButton(_ title: String, symbol: String) -> some View {
        Button(title, systemImage: symbol) {
            navigator.settingsPath = [.signIn]
            navigator.settingsShown = true
        }
    }
}

struct ScreenList<Content: View>: View {
    @ViewBuilder let content: Content

    var body: some View {
        List {
            SyncSection()
            content
        }
    }
}
