import FinancesKit
import SwiftUI

struct FirstRunScreen: View {
    @Environment(AppStore.self) private var store
    @Environment(\.openURL) private var openURL
    let tab: AppTab
    let view: FirstRunView

    var body: some View {
        List {
            if store.sync != .syncing { SyncSection() }
            ContentUnavailableView {
                Image(systemName: tab.symbol)
                    .font(.largeTitle)
                    .foregroundStyle(.secondary)
            } description: {
                if let bank = view.bank {
                    VStack(spacing: 6) {
                        Text(bank.name).font(.headline).foregroundStyle(.primary)
                        ConnectionStatusLabel(status: bank.status)
                    }
                } else {
                    Text(view.about[tab.rawValue] ?? "")
                }
            } actions: {
                action.buttonStyle(.borderedProminent)
            }
            .containerRelativeFrame(.vertical) { height, _ in height * 0.75 }
            .listRowBackground(Color.clear)
            .listRowSeparator(.hidden)
        }
        .refreshable { await store.reload() }
        .navigationTitle(tab.title)
        .navigationBarTitleDisplayMode(.inline)
    }

    @ViewBuilder
    private var action: some View {
        if view.bank == nil {
            Button(view.add, systemImage: "plus") {
                if let url = store.webPage("settings/connections") { openURL(url) }
            }
        } else {
            NavigationLink(view.connections, value: Destination.connections)
        }
    }
}
