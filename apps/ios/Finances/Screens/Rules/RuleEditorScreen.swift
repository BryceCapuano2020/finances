import FinancesKit
import SwiftUI

struct RuleEditorScreen: View {
    @Environment(AppStore.self) private var store
    @Environment(\.dismiss) private var dismiss
    let id: String?
    var presented = false
    @State private var view: RuleEditorView?
    @State private var draft: RuleDraft?
    @State private var shown: [String] = []
    @State private var showsAll = false
    @State private var savedId: String?
    @State private var saving = false
    @State private var failed = false
    @State private var unapplied: Unapplied?

    private struct Unapplied {
        let id: String
        let previous: String?
    }

    var body: some View {
        ScrollViewReader { proxy in
            List {
                SyncSection()
                if failed { ErrorLine(text: "Rule not saved").id("error") }
                if let view, let binding = Binding($draft) {
                    if let missing = view.missing {
                        EmptyLine(text: missing)
                    } else {
                        RuleConditions(view: view, draft: binding, shown: $shown)
                        RuleActions(view: view, draft: binding, shown: $shown)
                        if let id {
                            Section {
                                Button("Delete rule", systemImage: "trash", role: .destructive) { delete(id) }
                                    .frame(minHeight: 44)
                            }
                        }
                        RuleMatches(matches: view.matches, showsAll: $showsAll)
                    }
                } else {
                    ProgressView().frame(maxWidth: .infinity)
                }
            }
            .onChange(of: failed) {
                if failed { withAnimation { proxy.scrollTo("error", anchor: .top) } }
            }
        }
        .scrollDismissesKeyboard(.interactively)
        .navigationTitle(id == nil ? "New rule" : "Edit rule")
        .navigationBarTitleDisplayMode(.inline)
        .toolbar {
            if presented {
                ToolbarItem(placement: .cancellationAction) { Button("Cancel") { dismiss() } }
            }
            ToolbarItem(placement: .confirmationAction) {
                Button("Save", action: save)
                    .disabled(view?.valid != true || view?.missing != nil || saving)
            }
        }
        .loading($view, from: "ruleEditor", with: RuleEditorParams(id: id ?? savedId, draft: draft, shown: draft == nil ? nil : shown, all: showsAll))
        .onChange(of: view) {
            guard draft == nil, let view else { return }
            draft = view.draft
            shown = view.shown
        }
        .alert("Rule saved. Past transactions not updated", isPresented: .constant(unapplied != nil), presenting: unapplied) { rule in
            Button("Retry") {
                unapplied = nil
                Task { await apply(rule) }
            }
            Button("Done", role: .cancel) {
                unapplied = nil
                dismiss()
            }
        }
    }

    private func save() {
        guard let draft, let view else { return }
        saving = true
        failed = false
        let target = id ?? savedId
        let previous = view.previous
        Task {
            do {
                guard let made = try await store.saveRule(target, draft) else {
                    saving = false
                    return
                }
                if target == nil { savedId = made }
                await apply(Unapplied(id: made, previous: id == nil ? nil : previous))
            } catch {
                failed = true
                saving = false
            }
        }
    }

    private func apply(_ rule: Unapplied) async {
        saving = true
        do {
            try await store.applyRule(rule.id, previous: rule.previous)
            dismiss()
        } catch {
            unapplied = rule
        }
    }

    private func delete(_ id: String) {
        dismiss()
        Task { try? await store.deleteRule(id) }
    }
}
