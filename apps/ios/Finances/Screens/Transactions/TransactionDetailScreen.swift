import FinancesKit
import SwiftUI

struct TransactionDetailScreen: View {
    @Environment(AppStore.self) private var store
    let id: String
    @State private var view: TransactionView?

    var body: some View {
        ScreenList {
            if let transaction = view?.transaction {
                Section {
                    Figure(label: "Amount") { SignedChip(amount: transaction.amount) }
                    Figure("Date", text: PeriodLabel.date(transaction.date, .dateTime.month(.wide).day().year()))
                    Figure("Category", text: transaction.categoryName)
                    Figure("Account", text: transaction.account)
                }
                Section {
                    Toggle("Reviewed", isOn: reviewed(transaction.reviewed))
                }
                Section {
                    DetailsDisclosure {
                        Figure("Statement", text: transaction.statement)
                        if !transaction.notes.isEmpty { Figure("Notes", text: transaction.notes) }
                    }
                }
            } else if view != nil {
                EmptyLine(text: "Transaction not found")
            }
        }
        .navigationTitle(view?.transaction?.title ?? "")
        .navigationBarTitleDisplayMode(.inline)
        .loading($view, from: "transaction", with: IdParams(id))
    }

    private func reviewed(_ current: Bool) -> Binding<Bool> {
        Binding(get: { current }) { value in
            Task { try? await store.review(id, value) }
        }
    }
}
