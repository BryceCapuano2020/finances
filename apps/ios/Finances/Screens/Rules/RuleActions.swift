import FinancesKit
import SwiftUI

struct RuleActions: View {
    @Environment(AppStore.self) private var store
    let view: RuleEditorView
    @Binding var draft: RuleDraft
    @Binding var shown: [String]
    @State private var picking: Picking?
    @State private var newTag = ""

    private enum Picking: String, Identifiable {
        case category, payback
        var id: String { rawValue }
    }

    var body: some View {
        Section {
            if shown.contains("category") {
                RuleField(label: "Category", issue: view.issues.category, remove: { remove("category") }) {
                    choice(view.category) { picking = .category }
                }
            }
            if shown.contains("rename") {
                RuleField(label: "Rename merchant", issue: view.issues.rename, remove: { remove("rename") }) {
                    TextField("Name", text: $draft.rename)
                        .autocorrectionDisabled()
                        .frame(minHeight: 44)
                }
            }
            if shown.contains("payback") {
                RuleField(label: "Payback for", issue: view.issues.payback, remove: { remove("payback") }) {
                    choice(view.payback) { picking = .payback }
                }
            }
            if shown.contains("tags") {
                RuleField(label: "Tags", issue: view.issues.tags, remove: { remove("tags") }) { tags }
            }
            if shown.contains("hide") {
                RuleField(label: "Hide from spending", remove: { remove("hide") }) { EmptyView() }
            }
            RuleAddMenu(title: "Add action", options: view.actions) { field in
                shown.append(field)
                draft.add(field)
            }
        } header: {
            SectionTitle("Then")
        }
        .sheet(item: $picking) { target in
            CategoryPickerSheet(current: target == .category ? draft.categoryId : draft.paybackCategoryId) { picked in
                switch target {
                case .category: draft.categoryId = picked ?? ""
                case .payback: draft.paybackCategoryId = picked ?? ""
                }
            }
        }
    }

    private func choice(_ name: String, open: @escaping () -> Void) -> some View {
        Button(action: open) {
            HStack {
                Text(name).foregroundStyle(Color.primary)
                Spacer()
                Image(systemName: "chevron.up.chevron.down")
                    .font(.caption)
                    .foregroundStyle(.secondary)
            }
            .frame(minHeight: 44)
            .contentShape(Rectangle())
        }
        .foregroundStyle(.primary)
    }

    @ViewBuilder
    private var tags: some View {
        ForEach(view.tags) { tag in
            Button {
                if tag.selected {
                    draft.tagIds.removeAll { $0 == tag.id }
                } else {
                    draft.tagIds.append(tag.id)
                }
            } label: {
                HStack {
                    Text("#\(tag.name)").foregroundStyle(Color.primary)
                    Spacer()
                    if tag.selected { Image(systemName: "checkmark").foregroundStyle(.tint) }
                }
                .frame(minHeight: 44)
                .contentShape(Rectangle())
            }
            .buttonStyle(.borderless)
        }
        TextField("New tag", text: $newTag)
            .textInputAutocapitalization(.never)
            .autocorrectionDisabled()
            .frame(minHeight: 44)
            .onSubmit(createTag)
    }

    private func createTag() {
        let name = newTag
        Task {
            guard let made = try? await store.createTag(name) else { return }
            if !draft.tagIds.contains(made) { draft.tagIds.append(made) }
            newTag = ""
        }
    }

    private func remove(_ field: String) {
        shown.removeAll { $0 == field }
        draft.remove(field)
    }
}
