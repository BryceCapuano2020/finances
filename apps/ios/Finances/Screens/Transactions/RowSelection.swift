import FinancesKit
import SwiftUI

struct RowSelection: ViewModifier {
    @Environment(AppStore.self) private var store
    @Environment(Navigator.self) private var navigator
    let query: TransactionsQuery
    let group: String
    let collapsed: Set<String>
    let olderDone: Bool
    @Binding var editMode: EditMode
    @Binding var selection: Set<String>
    @Binding var preset: TransactionsLaunch.Selecting?
    @State private var picks: TransactionPicksView?
    @State private var sheet: Sheet?

    private enum Sheet: String, Identifiable {
        case category, tag
        var id: String { rawValue }
    }

    func body(content: Content) -> some View {
        content
            .toolbar { toolbar }
            .toolbar(editMode.isEditing ? .hidden : .automatic, for: .tabBar)
            .loading($picks, from: "transactionPicks", with: editMode.isEditing ? params : nil)
            .onChange(of: picks) {
                guard let picks else { return }
                selection = picks.kept(selection)
                runPreset(picks)
            }
            .onChange(of: selection) { old, new in
                guard let picks, new.count > picks.limit else { return }
                selection = old
                store.tell(picks.full)
            }
            .onChange(of: editMode.isEditing ? "\(selection.count) selected" : nil) { _, title in
                navigator.selecting = title
            }
            .onDisappear { navigator.selecting = nil }
            .sheet(item: $sheet) { sheet in
                switch sheet {
                case .category:
                    CategoryPickerSheet(unmarked: true) { category in
                        patch(RowPatch(categoryId: .some(category)))
                    }
                case .tag:
                    TagPickerSheet(pick: { tag($0.id) }, create: createTag)
                }
            }
    }

    @ToolbarContentBuilder
    private var toolbar: some ToolbarContent {
        if editMode.isEditing {
            if let picks, picks.offersAll(olderDone: olderDone) {
                ToolbarItem(placement: .topBarLeading) {
                    let every = selection.count == picks.ids.count
                    Button(every ? "Select none" : "Select all") {
                        selection = every ? [] : Set(picks.ids)
                    }
                }
            }
            ToolbarItem(placement: .topBarTrailing) {
                Button("Done") {
                    editMode = .inactive
                    selection = []
                }
            }
            ToolbarItemGroup(placement: .bottomBar) {
                Button("Category") { sheet = .category }
                    .disabled(chosen.isEmpty || picks?.allSplit(chosen) == true)
                Spacer()
                Button("Tag") { sheet = .tag }
                    .disabled(chosen.isEmpty)
                Spacer()
                Button("Reviewed") { patch(RowPatch(reviewed: true)) }
                    .disabled(chosen.isEmpty)
            }
        }
    }

    private var params: TransactionPicksParams {
        TransactionPicksParams(query: query, group: group, collapsed: collapsed)
    }

    private var chosen: [String] {
        picks?.chosen(selection) ?? []
    }

    private func patch(_ set: RowPatch) {
        let ids = chosen
        Task { try? await store.patchRows(ids, set) }
    }

    private func tag(_ tagId: String) {
        let ids = chosen
        guard !ids.isEmpty else { return }
        Task { try? await store.tagRows(ids, tagId) }
    }

    private func createTag(_ name: String) {
        Task {
            guard let made = try? await store.createTag(name), editMode.isEditing else { return }
            tag(made)
        }
    }

    private func runPreset(_ picks: TransactionPicksView) {
        guard let asked = preset else { return }
        preset = nil
        selection = Set(picks.ids.prefix(asked.count))
        switch asked.act {
        case "category": sheet = .category
        case "reviewed": patch(RowPatch(reviewed: true))
        case "tag": sheet = .tag
        default: break
        }
    }
}
