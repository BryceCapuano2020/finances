import FinancesKit
import SwiftUI

struct AgentCapSheet: View {
    @Environment(AppStore.self) private var store
    @Environment(\.dismiss) private var dismiss
    let row: AgentsView.Row
    let save: (Int) -> Void
    @State private var text = ""
    @State private var checked: AgentCapView?

    var body: some View {
        NavigationStack {
            Form {
                Section("Daily cap") {
                    TextField("Rows", text: $text)
                        .keyboardType(.numberPad)
                    if let problem = checked?.problem { ErrorLine(text: problem) }
                }
            }
            .navigationTitle(row.name)
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) { Button("Cancel") { dismiss() } }
                ToolbarItem(placement: .confirmationAction) {
                    Button("Save") {
                        guard let cap = checked?.cap else { return }
                        save(cap)
                        dismiss()
                    }
                    .disabled(checked?.cap == nil)
                }
            }
        }
        .presentationDetents([.medium])
        .onAppear { text = row.cap }
        .loading($checked, from: "agentCap", with: AgentCapParams(text))
    }
}
