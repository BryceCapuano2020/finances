import FinancesKit
import SwiftUI

struct CategoryMergeList: View {
    let targets: [CategoryEditorView.Target]
    let pick: (String) -> Void

    var body: some View {
        List(targets) { target in
            Button { pick(target.id) } label: {
                HStack(spacing: 12) {
                    CategoryIcon(key: target.icon)
                    VStack(alignment: .leading, spacing: 2) {
                        Text(target.name).foregroundStyle(Color.primary)
                        Text(target.group).font(.footnote).foregroundStyle(Color.secondary)
                    }
                    Spacer(minLength: 0)
                }
                .frame(minHeight: 44)
                .contentShape(Rectangle())
            }
            .foregroundStyle(.primary)
        }
        .navigationTitle("Merge into")
        .navigationBarTitleDisplayMode(.inline)
    }
}

struct CategoryMergeSheet: View {
    @Environment(AppStore.self) private var store
    @Environment(\.dismiss) private var dismiss
    let id: String
    @State private var view: CategoryEditorView?

    var body: some View {
        PageStack {
            CategoryMergeList(targets: view?.targets ?? []) { into in
                Task { try? await store.mergeCategory(id, into: into, verb: "Merged") }
                dismiss()
            }
            .toolbar {
                ToolbarItem(placement: .cancellationAction) { Button("Cancel") { dismiss() } }
            }
            .loading($view, from: "categoryEditor", with: CategoryEditorParams(id: id))
        }
    }
}
