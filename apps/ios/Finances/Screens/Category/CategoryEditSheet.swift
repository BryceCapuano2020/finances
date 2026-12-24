import FinancesKit
import SwiftUI

struct CategoryEditSheet: View {
    @Environment(AppStore.self) private var store
    @Environment(\.dismiss) private var dismiss
    let edit: CategoryPageView.Edit
    let merge: (String) -> Void
    @State private var draft: CategoryDraft
    @State private var check: CategoryCheck?
    @State private var newGroup = false
    @State private var into = ""
    @State private var failed = false

    init(edit: CategoryPageView.Edit, merge: @escaping (String) -> Void) {
        self.edit = edit
        self.merge = merge
        _draft = State(initialValue: edit.draft)
        _into = State(initialValue: launchState("categorySheet") == "merge"
            ? edit.targets.first?.id ?? "" : "")
    }

    var body: some View {
        PageStack {
            ScrollViewReader { proxy in
                form.task {
                    if !into.isEmpty { proxy.scrollTo("merge", anchor: .bottom) }
                }
            }
            .navigationTitle(edit.draft.name)
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) { Button("Cancel") { dismiss() } }
                ToolbarItem(placement: .confirmationAction) {
                    Button("Save", action: save).disabled(check?.valid != true)
                }
            }
            .loading($check, from: "categoryDraft", with: CategoryDraftParams(draft))
            .alert("Save failed", isPresented: $failed) {
                Button("OK", role: .cancel) {}
            }
        }
    }

    private var form: some View {
        Form {
            Section {
                LabeledField("Name") {
                    TextField("Name", text: $draft.name)
                        .autocorrectionDisabled()
                }
                if let taken = check?.taken {
                    Text(taken).font(.footnote).foregroundStyle(.secondary)
                }
                if newGroup {
                    LabeledField("Group") {
                        TextField("Group", text: $draft.group)
                            .autocorrectionDisabled()
                    }
                } else {
                    Picker("Group", selection: $draft.group) {
                        ForEach(edit.groups, id: \.self) { Text($0).tag($0) }
                    }
                    .tint(.primary)
                    Button("New group", systemImage: "plus") {
                        newGroup = true
                        draft.group = ""
                    }
                }
            }
            Section {
                Picker("Type", selection: $draft.kind) {
                    ForEach(edit.kinds, id: \.value) { Text($0.label).tag($0.value) }
                }
                .tint(.primary)
                if draft.kind == "expense" {
                    Picker("Budget type", selection: variability) {
                        ForEach(edit.variability, id: \.value) { Text($0.label).tag($0.value) }
                    }
                    .tint(.primary)
                    Toggle("Rollover", isOn: $draft.rollover)
                }
                Toggle("Hide", isOn: $draft.disabled)
            }
            if !edit.targets.isEmpty {
                Section {
                    TargetPicker(label: "Merge into", targets: edit.targets, selection: $into)
                    Button("Merge") { merge(into) }.disabled(into.isEmpty)
                }
                .id("merge")
            }
        }
    }

    private var variability: Binding<String> {
        Binding(get: { draft.variability ?? "flexible" }) { draft.variability = $0 }
    }

    private func save() {
        let wanted = draft
        Task {
            do {
                try await store.saveCategory(wanted)
                dismiss()
            } catch {
                failed = true
            }
        }
    }
}

struct CategoryDeleteSheet: View {
    @Environment(\.dismiss) private var dismiss
    let name: String
    let targets: [CategoryPageView.Target]
    let delete: (String) -> Void
    @State private var into = ""

    var body: some View {
        PageStack {
            Form {
                TargetPicker(label: "Move transactions to", targets: targets, selection: $into)
                Button("Delete", systemImage: "trash", role: .destructive) { delete(into) }
                    .disabled(into.isEmpty)
            }
            .navigationTitle("Delete \(name)")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) { Button("Cancel") { dismiss() } }
            }
        }
        .presentationDetents([.medium])
    }
}

private struct TargetPicker: View {
    let label: String
    let targets: [CategoryPageView.Target]
    @Binding var selection: String

    var body: some View {
        Picker(label, selection: $selection) {
            Text("None").tag("")
            ForEach(targets) { target in
                VStack(alignment: .leading) {
                    Text(target.name)
                    Text(target.group).font(.footnote).foregroundStyle(.secondary)
                }
                .tag(target.id)
            }
        }
        .pickerStyle(.navigationLink)
    }
}
