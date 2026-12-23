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

    func body(content: Content) -> some View {
        content
            .alert("Rename", isPresented: Binding(get: { target != nil }, set: { if !$0 { target = nil } }), presenting: target) { account in
                TextField(account.name, text: $draft)
                    .onChange(of: draft) { while draft.utf16.count > limit { draft.removeLast() } }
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
