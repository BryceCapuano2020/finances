import FinancesKit
import SwiftUI

struct CloseAccountSheet: View {
    @Environment(AppStore.self) private var store
    @Environment(\.dismiss) private var dismiss
    let id: String
    @State private var view: AccountCloseView?
    @State private var sending = false

    var body: some View {
        PageStack {
            ScreenList {
                if let closing = view?.closing {
                    Section {
                        FigureStrip {
                            ForEach(closing.figures, id: \.label) { figure in
                                Figure(label: figure.label) {
                                    Text(figure.value).foregroundStyle(figure.tone.color)
                                }
                            }
                        }
                    }
                    Section {
                        Button(closing.confirm) { close() }
                            .fontWeight(.semibold)
                            .frame(maxWidth: .infinity, minHeight: 44)
                            .disabled(sending)
                    }
                }
            }
            .navigationTitle("Net worth")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button("Cancel") { dismiss() }.disabled(sending)
                }
            }
        }
        .presentationDetents([.medium, .large])
        .interactiveDismissDisabled(sending)
        .loading($view, from: "accountClose", with: IdParams(id))
        .onChange(of: view) { leaveIfOver() }
        .onChange(of: sending) { leaveIfOver() }
    }

    private func leaveIfOver() {
        if view?.isOver(whileSending: sending) == true { dismiss() }
    }

    private func close() {
        guard !sending else { return }
        sending = true
        Task {
            do {
                try await store.closeImported(id)
                dismiss()
            } catch {
                sending = false
            }
        }
    }
}
