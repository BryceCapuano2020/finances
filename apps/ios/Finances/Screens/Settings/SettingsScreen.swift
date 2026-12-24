import FinancesKit
import SwiftUI

struct SettingsScreen: View {
    @Binding var demo: Bool
    @Environment(AppStore.self) private var store
    @State private var status = SyncStatusView?.none
    @State private var items: String?
    @State private var syncs: String?
    @State private var leaving = false

    var body: some View {
        ScreenList {
            if let status {
                Section {
                    NavigationLink(value: Destination.connections) {
                        SyncStatusRow(status: status)
                    }
                }
            }
            Section {
                page("Categories", "square.grid.2x2", .categories)
                page("Rules", "wand.and.stars", .rules)
                page("Connections", "building.columns", .connections)
                page("Activity", "clock.arrow.circlepath", .activity)
                page("Display", "textformat.size", .display)
                page("Agents", "powerplug", .agents)
                page("Data", "square.and.arrow.up", .data)
            }
            Section { Toggle("Demo", isOn: $demo) }
            Section {
                page("Sign-in", "key", .signIn)
                if !demo && store.storedCredentials() != nil {
                    Button("Sign out", role: .destructive) { leaving = true }
                        .confirmationDialog("Sign out", isPresented: $leaving) {
                            Button("Sign out", role: .destructive) { Task { await store.signOut() } }
                        }
                }
            }
        }
        .navigationTitle("Settings")
        .task(id: store.revision) { await readServer() }
        .refreshable {
            await store.reload()
            await readServer()
        }
        .loading($status, from: "syncStatus", with: params)
    }

    private var params: SyncStatusParams? {
        if store.demo { return SyncStatusParams(demo: true) }
        guard let items, let syncs else { return nil }
        return SyncStatusParams(demo: false, items: items, syncs: syncs, nowMs: Date.nowMs)
    }

    private func readServer() async {
        guard !store.demo, store.hasData else { return }
        items = await store.read("api/plaid/items", keeping: items)
        syncs = await store.read("api/sync-status", keeping: syncs)
    }

    private func page(_ title: String, _ symbol: String, _ destination: Destination) -> some View {
        NavigationLink(value: destination) {
            Label {
                Text(title).foregroundStyle(.primary)
            } icon: {
                Image(systemName: symbol)
            }
            .frame(minHeight: 36)
        }
    }
}

private struct SyncStatusRow: View {
    let status: SyncStatusView

    var body: some View {
        VStack(alignment: .leading, spacing: 2) {
            Figure(label: "Last sync") {
                HStack(spacing: 6) {
                    Circle()
                        .fill(status.alert ? Color.orange : Color.green)
                        .frame(width: 8, height: 8)
                    Text(status.text)
                }
            }
            ForEach(status.notes, id: \.self) { note in
                Text(note)
                    .font(.footnote)
                    .foregroundStyle(.orange)
            }
        }
        .accessibilityElement(children: .ignore)
        .accessibilityLabel(status.detail)
    }
}

extension Date {
    static var nowMs: Int {
        Int(now.timeIntervalSince1970 / 60) * 60_000
    }
}
