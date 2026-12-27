import FinancesKit
import SwiftUI

struct CategoryPickerSheet: View {
    @Environment(\.dismiss) private var dismiss
    var current: String?
    var unmarked = false
    var unset: String?
    let pick: (String?) -> Void
    @State private var text = ""
    @State private var view: CategoryChoicesView?

    var body: some View {
        PageStack {
            List {
                ForEach(view?.rows ?? [], id: \.id) { choice in
                    Button {
                        pick(choice.id)
                        dismiss()
                    } label: {
                        HStack(spacing: 12) {
                            CategoryIcon(key: choice.icon)
                            VStack(alignment: .leading, spacing: 2) {
                                Text(choice.name).foregroundStyle(Color.primary)
                                if !choice.group.isEmpty {
                                    Text(choice.group).font(.footnote).foregroundStyle(Color.secondary)
                                }
                            }
                            Spacer()
                            if choice.selected {
                                Image(systemName: "checkmark").foregroundStyle(.tint)
                            }
                        }
                    }
                }
                if view?.rows.isEmpty == true { EmptyLine(text: "No match") }
            }
            .searchable(text: $text, placement: .navigationBarDrawer(displayMode: .always), prompt: "Category")
            .autocorrectionDisabled()
            .navigationTitle("Category")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) { Button("Cancel") { dismiss() } }
            }
            .loading(
                $view, from: "categoryChoices",
                with: CategoryChoicesParams(current: current, text: text, unmarked: unmarked, unset: unset)
            )
        }
    }
}
