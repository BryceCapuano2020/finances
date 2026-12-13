import FinancesKit
import SwiftUI

struct TransactionDetailScreen: View {
    @Environment(AppStore.self) private var store
    let id: String

    var body: some View {
        ScreenList {
            if let transaction = store.snapshot?.transactions.first(where: { $0.id == id }) {
                let category = store.snapshot?.category(transaction.categoryId)
                Section {
                    Figure(label: "Amount") { SignedChip(cents: transaction.amountCents, kind: category?.kind) }
                    Figure("Date", text: PeriodLabel.date(transaction.date, .dateTime.month(.wide).day().year()))
                    Figure("Category", text: category?.name ?? "Uncategorized")
                    Figure("Account", text: store.snapshot?.account(transaction.accountId)?.name ?? "")
                }
                Section {
                    Toggle("Reviewed", isOn: reviewed(transaction))
                }
                Section {
                    DetailsDisclosure {
                        Figure("Statement", text: transaction.rawDescription)
                        if !transaction.notes.isEmpty { Figure("Notes", text: transaction.notes) }
                    }
                }
            } else {
                EmptyLine(text: "Transaction not found")
            }
        }
        .navigationTitle(store.snapshot?.transactions.first { $0.id == id }?.merchant ?? "")
        .navigationBarTitleDisplayMode(.inline)
    }

    private func reviewed(_ transaction: FinancesKit.Transaction) -> Binding<Bool> {
        Binding(get: { transaction.reviewed }) { value in
            Task { try? await store.apply(.review(transaction, reviewed: value)) }
        }
    }
}
