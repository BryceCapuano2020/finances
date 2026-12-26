import FinancesKit
import SwiftUI

struct AmountSheet: View {
    @Environment(\.dismiss) private var dismiss
    let title: String
    let save: (String) async throws -> Void
    @State private var text: String
    @State private var error: String?
    @FocusState private var focused: Bool

    init(title: String, start: String, save: @escaping (String) async throws -> Void) {
        self.title = title
        self.save = save
        _text = State(initialValue: start)
    }

    var body: some View {
        PageStack {
            Form {
                Section {
                    TextField("Amount", text: $text.asTyped)
                        .keyboardType(.decimalPad)
                        .ungrouping($text.asTyped)
                        .focused($focused)
                        .font(.title3)
                        .monospacedDigit()
                } footer: {
                    if let error { ErrorLine(text: error) }
                }
            }
            .navigationTitle(title)
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) { Button("Cancel") { dismiss() } }
                ToolbarItem(placement: .confirmationAction) { Button("Save") { submit() } }
            }
            .onAppear { focused = true }
        }
        .presentationDetents([.height(220), .medium])
        .presentationBackground(Color(.systemGroupedBackground))
    }

    private func submit() {
        Task {
            do {
                try await save(text)
                dismiss()
            } catch SharedLogicError.failed(let message) {
                error = message
            } catch {
                dismiss()
            }
        }
    }
}
