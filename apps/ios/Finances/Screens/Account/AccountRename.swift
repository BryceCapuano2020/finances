import FinancesKit
import SwiftUI

struct RenamedAccount: Equatable {
    let id: String
    let name: String
}

private struct AccountRename: ViewModifier {
    @Environment(AppStore.self) private var store
    @Binding var target: RenamedAccount?
    let limit: Int
    @State private var draft = ""

    private func cut() {
        var name = draft
        while limit > 0, name.utf16.count > limit { name.removeLast() }
        if name != draft { draft = name }
    }

    func body(content: Content) -> some View {
        content
            .alert("Rename", isPresented: Binding(get: { target != nil }, set: { if !$0 { target = nil } }), presenting: target) { account in
                TextField(account.name, text: $draft)
                    .autocorrectionDisabled()
                    .onChange(of: draft) { cut() }
                Button("Cancel", role: .cancel) {}
                Button("Save") {
                    let name = draft
                    Task { try? await store.renameAccount(account.id, name) }
                }
            }
            .onChange(of: target) { draft = target?.name ?? "" }
    }
}

extension View {
    func renaming(_ target: Binding<RenamedAccount?>, limit: Int) -> some View {
        modifier(AccountRename(target: target, limit: limit))
    }
}
