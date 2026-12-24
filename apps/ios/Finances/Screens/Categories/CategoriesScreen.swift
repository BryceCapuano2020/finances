import FinancesKit
import SwiftUI

struct CategoriesScreen: View {
    @Environment(AppStore.self) private var store
    @State private var view: CategoryListView?
    @State private var sheet: CategorySheet?
    @State private var launch = CategoriesLaunch(defaults: .standard)

    var body: some View {
        ScreenList {
            if let view {
                if view.groups.isEmpty { EmptyLine(text: "No categories") }
                ForEach(view.groups, id: \.title) { section($0) }
            } else if store.hasData || store.sync == .syncing {
                ProgressView().frame(maxWidth: .infinity)
            } else {
                EmptyLine(text: "No data yet")
            }
        }
        .navigationTitle("Categories")
        .navigationBarTitleDisplayMode(.inline)
        .toolbar {
            ToolbarItem(placement: .primaryAction) {
                Button("Add category", systemImage: "plus") { sheet = .add }
            }
        }
        .loading($view, from: "categories")
        .task(id: view == nil) { await runLaunch() }
        .sheet(item: $sheet) { opened in
            switch opened {
            case .add: CategoryEditorSheet(id: nil)
            case .edit(let id): CategoryEditorSheet(id: id)
            case .merge(let id): CategoryMergeSheet(id: id)
            }
        }
    }

    private func section(_ group: CategoryListView.Group) -> some View {
        Section {
            ForEach(group.rows) { line($0) }
        } header: {
            SectionTitle(title: group.title) {
                Text("Transactions").foregroundStyle(Color.secondary)
            }
        }
    }

    private func line(_ row: CategoryListView.Row) -> some View {
        Button { sheet = .edit(row.id) } label: { CategoryRow(row: row) }
            .foregroundStyle(.primary)
            .swipeActions(edge: .trailing, allowsFullSwipe: false) {
                hideButton(row).tint(.gray)
                if row.canMerge { mergeButton(row).tint(.indigo) }
            }
            .contextMenu {
                Button("Edit", systemImage: "pencil") { sheet = .edit(row.id) }
                hideButton(row)
                if row.canMerge { mergeButton(row) }
            }
    }

    private func hideButton(_ row: CategoryListView.Row) -> some View {
        Button(row.hidden ? "Show" : "Hide", systemImage: row.hidden ? "eye" : "eye.slash") {
            Task { try? await store.hideCategory(row.id, !row.hidden) }
        }
    }

    private func mergeButton(_ row: CategoryListView.Row) -> some View {
        Button("Merge", systemImage: "arrow.triangle.merge") { sheet = .merge(row.id) }
    }

    private func runLaunch() async {
        guard let asked = launch, let rows = view?.groups.flatMap(\.rows), !rows.isEmpty else { return }
        launch = nil
        let target = rows.first(where: \.canMerge) ?? rows[0]
        switch asked.state {
        case .add: sheet = .add
        case .edit: sheet = .edit(target.id)
        case .merge: sheet = .merge(target.id)
        case .undo: try? await store.hideCategory(target.id, true)
        }
    }
}

private enum CategorySheet: Identifiable {
    case add
    case edit(String)
    case merge(String)

    var id: String {
        switch self {
        case .add: "add"
        case .edit(let id): "edit \(id)"
        case .merge(let id): "merge \(id)"
        }
    }
}
