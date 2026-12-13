import FinancesKit
import SwiftUI

struct RoomsView: View {
    let model: RoomsModel
    @AppStorage("demo") private var demo = false
    @State private var showingSettings = false

    var body: some View {
        NavigationStack {
            List {
                StatusSection(status: model.status) { showingSettings = true }
                Section {
                    ForEach(model.rows) { row in
                        RoomRowView(row: row)
                    }
                }
            }
            .navigationTitle(demo ? "Demo" : "Finances")
            .toolbar {
                Button("Settings", systemImage: "gearshape") { showingSettings = true }
            }
            .refreshable { await model.load(demo: demo) }
            .task(id: demo) { await model.load(demo: demo) }
            .sheet(isPresented: $showingSettings, onDismiss: { Task { await model.load(demo: demo) } }) {
                SettingsView(model: model, demo: $demo)
            }
        }
    }
}

struct RoomRowView: View {
    let row: RoomRow

    var body: some View {
        VStack(alignment: .leading, spacing: 2) {
            Text(row.label)
                .font(.subheadline)
                .foregroundStyle(.secondary)
            Text(row.value)
                .font(.title2.weight(.semibold))
                .monospacedDigit()
        }
        .padding(.vertical, 4)
        .accessibilityElement(children: .combine)
    }
}
