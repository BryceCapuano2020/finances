import FinancesKit
import SwiftUI

struct CategoryFields: View {
    let view: CategoryEditorView
    @Binding var draft: CategoryEditorView.Draft

    var body: some View {
        Section {
            LabeledContent("Name") {
                TextField("Name", text: $draft.name)
                    .autocorrectionDisabled()
                    .multilineTextAlignment(.trailing)
            }
            if let taken = view.taken { ErrorLine(text: taken) }
            LabeledContent("Group") {
                HStack(spacing: 4) {
                    TextField("Group", text: $draft.group)
                        .autocorrectionDisabled()
                        .multilineTextAlignment(.trailing)
                    Menu {
                        ForEach(view.groups, id: \.self) { group in
                            Button(group) { draft.group = group }
                        }
                    } label: {
                        Image(systemName: "chevron.up.chevron.down")
                            .frame(width: 44, height: 44)
                    }
                    .accessibilityLabel("Groups")
                }
            }
        }
        .onChange(of: draft.name) { draft.name = String(draft.name.prefix(view.maxName)) }
        .onChange(of: draft.group) { draft.group = String(draft.group.prefix(view.maxName)) }
        Section {
            picker("Type", selection: $draft.kind, choices: view.kinds)
            if draft.kind == "expense" {
                picker("Budget type", selection: $draft.variability, choices: view.budgetTypes)
                Toggle("Rollover", isOn: $draft.rollover)
            }
            Toggle("Hide", isOn: $draft.hidden)
        }
        .onChange(of: draft.kind) {
            guard draft.kind != "expense" else { return }
            draft.rollover = false
            draft.variability = "flexible"
        }
    }

    private func picker(
        _ title: String, selection: Binding<String>, choices: [CategoryEditorView.Choice]
    ) -> some View {
        Picker(title, selection: selection) {
            ForEach(choices, id: \.value) { Text($0.label).tag($0.value) }
        }
        .tint(.primary)
    }
}
