import FinancesKit
import SwiftUI

struct TagPickerSheet: View {
    @Environment(AppStore.self) private var store
    @Environment(\.dismiss) private var dismiss
    let id: String
    let selected: [String]
    @State private var text = ""
    @State private var view: TagChoicesView?

    var body: some View {
        PageStack {
            List {
                if let problem = view?.problem { ErrorLine(text: problem) }
                ForEach(view?.rows ?? []) { tag in
                    Button {
                        let next = tag.selected ? selected.filter { $0 != tag.id } : selected + [tag.id]
                        Task { try? await store.setTags(id, next) }
                        dismiss()
                    } label: {
                        HStack {
                            Text("#\(tag.name)").foregroundStyle(Color.primary)
                            Spacer()
                            if tag.selected { Image(systemName: "checkmark").foregroundStyle(.tint) }
                        }
                    }
                }
                if let name = view?.create {
                    Button("Create #\(name)", systemImage: "plus") {
                        Task {
                            guard let made = try? await store.createTag(name) else { return }
                            let page: TransactionPageView? = await store.view("transaction", IdParams(id))
                            try? await store.setTags(id, (page?.tags?.map(\.id) ?? selected) + [made])
                        }
                        dismiss()
                    }
                }
            }
            .searchable(text: $text, placement: .navigationBarDrawer(displayMode: .always), prompt: "Tag")
            .autocorrectionDisabled()
            .navigationTitle("Tags")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) { Button("Cancel") { dismiss() } }
            }
            .loading($view, from: "tagChoices", with: TagChoicesParams(id: id, text: text))
        }
    }
}
