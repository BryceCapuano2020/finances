import FinancesKit
import SwiftUI

struct SuggestSheet: View {
    @Environment(\.dismiss) private var dismiss
    @Environment(AppStore.self) private var store
    let month: String
    @State private var draft: [String: String] = [:]
    @State private var view: BudgetSuggestView?

    private var params: SuggestParams { SuggestParams(month: month, draft: draft) }

    var body: some View {
        PageStack {
            Form {
                if let view {
                    Section {
                        ForEach(view.lines) { line in
                            VStack(alignment: .leading, spacing: 2) {
                                LabeledContent(line.name) {
                                    TextField(line.input, text: typed(line).asTyped)
                                        .keyboardType(.decimalPad)
                                        .ungrouping(typed(line).asTyped)
                                        .multilineTextAlignment(.trailing)
                                        .monospacedDigit()
                                }
                                .frame(minHeight: 44)
                                if let error = line.error { ErrorLine(text: error).font(.footnote) }
                            }
                        }
                    } header: {
                        SectionTitle(view.planned)
                    }
                }
            }
            .navigationTitle(view?.title ?? "")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) { Button("Cancel") { dismiss() } }
                ToolbarItem(placement: .confirmationAction) {
                    Button("Save") { save() }
                        .disabled(view == nil)
                }
            }
            .loading($view, from: "budgetSuggest", with: params)
        }
    }

    private func typed(_ line: BudgetSuggestView.Line) -> Binding<String> {
        Binding(get: { draft[line.id] ?? line.input }, set: { draft[line.id] = $0 })
    }

    private func save() {
        let params = params
        Task {
            try? await store.saveSuggested(params) { _ in dismiss() }
        }
    }
}
