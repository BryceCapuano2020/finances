import FinancesKit
import SwiftUI

struct RulesScreen: View {
    @Environment(AppStore.self) private var store
    @State private var view: RuleListView?
    @State private var opened: Opened?
    @State private var showsUnused = false
    @State private var editMode = EditMode.inactive

    private struct Opened: Identifiable {
        var rule: String?
        var id: String { rule ?? "new" }
    }

    var body: some View {
        List {
            SyncSection()
            if let view {
                if let empty = view.empty { EmptyLine(text: empty) }
                if !view.rows.isEmpty {
                    Section {
                        rows(view.rows)
                    } header: {
                        SectionTitle(title: "Order") {
                            Text("Matches").foregroundStyle(Color.secondary)
                        }
                    }
                }
                unused(view)
            } else if store.hasData || store.sync == .syncing {
                ProgressView().frame(maxWidth: .infinity)
            } else {
                EmptyLine(text: "No data")
            }
        }
        .environment(\.editMode, $editMode)
        .navigationTitle("Rules")
        .navigationBarTitleDisplayMode(.inline)
        .toolbar {
            if view?.empty == nil {
                ToolbarItem(placement: .topBarTrailing) {
                    Button(editMode.isEditing ? "Done" : "Reorder") {
                        withAnimation { editMode = editMode.isEditing ? .inactive : .active }
                    }
                }
            }
            ToolbarItem(placement: .topBarTrailing) {
                Button("New rule", systemImage: "plus") { opened = Opened() }
                    .disabled(!store.hasData)
            }
        }
        .loading($view, from: "ruleList")
        .task(id: view == nil) { runLaunch() }
        .sheet(item: $opened) { target in
            PageStack {
                RuleEditorScreen(id: target.rule, presented: true)
            }
            .overlay(alignment: .bottom) { UndoToast(lift: 12) }
        }
    }

    @ViewBuilder
    private func unused(_ view: RuleListView) -> some View {
        if let title = view.unusedTitle {
            Section {
                Button {
                    withAnimation { showsUnused.toggle() }
                } label: {
                    HStack {
                        Text(title).font(.headline)
                        Spacer()
                        Image(systemName: showsUnused ? "chevron.down" : "chevron.right")
                            .font(.caption.weight(.semibold))
                            .foregroundStyle(.secondary)
                    }
                    .frame(minHeight: 44)
                    .contentShape(Rectangle())
                }
                .buttonStyle(.plain)
                if showsUnused {
                    rows(view.unused)
                    Button("Clean up", systemImage: "trash", role: .destructive) {
                        Task { try? await store.cleanUpRules() }
                    }
                    .frame(minHeight: 44)
                }
            }
        }
    }

    private func rows(_ rows: [RuleRowData]) -> some View {
        ForEach(rows) { row in
            Button {
                opened = Opened(rule: row.id)
            } label: {
                RuleRow(row: row)
                    .foregroundStyle(.primary)
                    .contentShape(Rectangle())
            }
            .buttonStyle(.plain)
            .swipeActions {
                Button("Delete", systemImage: "trash", role: .destructive) { delete(row.id) }
            }
            .contextMenu {
                Button("Edit", systemImage: "pencil") { opened = Opened(rule: row.id) }
                Button("Delete", systemImage: "trash", role: .destructive) { delete(row.id) }
            }
        }
        .onMove { source, destination in move(rows, source, destination) }
        .deleteDisabled(true)
    }

    private func delete(_ id: String) {
        Task { try? await store.deleteRule(id) }
    }

    private func move(_ rows: [RuleRowData], _ source: IndexSet, _ destination: Int) {
        guard let from = source.first, destination != from, destination != from + 1 else { return }
        let target = rows[destination > from ? destination - 1 : destination]
        if view?.rows == rows {
            view?.rows.move(fromOffsets: source, toOffset: destination)
        } else {
            view?.unused.move(fromOffsets: source, toOffset: destination)
        }
        Task { try? await store.moveRule(rows[from].id, to: target.index) }
    }

    private func runLaunch() {
        guard let view, let asked = RulesLaunch.take() else { return }
        switch asked {
        case .editor: opened = (view.rows.first ?? view.unused.first).map { Opened(rule: $0.id) }
        case .new: opened = Opened()
        case .unused: showsUnused = true
        case .reorder: editMode = .active
        }
    }
}
