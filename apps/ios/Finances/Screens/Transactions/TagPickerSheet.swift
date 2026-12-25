import FinancesKit
import SwiftUI

struct TagPickerSheet: View {
    @Environment(AppStore.self) private var store
    @Environment(\.dismiss) private var dismiss
    var id: String?
    let pick: (TagChoicesView.Choice) -> Void
    let create: (String) -> Void
    @State private var text = ""
    @State private var view: TagChoicesView?

    var body: some View {
        PageStack {
            List {
                if let problem = view?.problem { ErrorLine(text: problem) }
                ForEach(view?.rows ?? []) { tag in
                    Button {
                        pick(tag)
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
                        create(name)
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
