import FinancesKit
import SwiftUI

struct CategoryEditorSheet: View {
    @Environment(AppStore.self) private var store
    @Environment(\.dismiss) private var dismiss
    let id: String?
    @State private var view: CategoryEditorView?
    @State private var draft: CategoryEditorView.Draft?
    @State private var merging = false

    var body: some View {
        NavigationStack {
            Form {
                if let view, !view.found {
                    EmptyLine(text: "Category not found")
                } else if let view, let draft = Binding($draft) {
                    CategoryFields(view: view, draft: draft)
                    if !view.targets.isEmpty {
                        Section {
                            Button("Merge into", systemImage: "arrow.triangle.merge") { merging = true }
                                .foregroundStyle(.primary)
                        }
                    }
                } else {
                    ProgressView().frame(maxWidth: .infinity)
                }
            }
            .navigationTitle(view?.title ?? "")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) { Button("Cancel") { dismiss() } }
                ToolbarItem(placement: .confirmationAction) {
                    Button("Save", action: save).disabled(view?.canSave != true)
                }
            }
            .navigationDestination(isPresented: $merging) {
                if let id {
                    CategoryMergeList(targets: view?.targets ?? []) { into in
                        Task { try? await store.mergeCategory(id, into: into, verb: "Merged") }
                        dismiss()
                    }
                }
            }
            .loading(
                $view, from: "categoryEditor",
                with: CategoryEditorParams(id: id, name: draft?.name, group: draft?.group))
            .onChange(of: view) { if draft == nil { draft = view?.draft } }
        }
        .interactiveDismissDisabled(draft != nil && draft != view?.draft)
    }

    private func save() {
        guard let draft else { return }
        Task { try? await store.saveCategory(id, draft) }
        dismiss()
    }
}
