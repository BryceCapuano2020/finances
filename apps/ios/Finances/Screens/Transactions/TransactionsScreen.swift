import FinancesKit
import SwiftUI

struct TransactionsScreen: View {
    @Environment(AppStore.self) private var store
    @Environment(PeriodState.self) private var periods

    var body: some View {
        let rows = transactions
        ScreenList {
            Section { PeriodBar() }
            Section {
                if rows.isEmpty { EmptyLine(text: "No transactions") }
                ForEach(rows, id: \.id) { transaction in
                    NavigationLink(value: Destination.transaction(transaction.id)) {
                        TransactionRow(transaction: transaction)
                    }
                }
            }
        }
    }

    private var transactions: [FinancesKit.Transaction] {
        let all = store.snapshot?.transactions ?? []
        let shown = periods.period.map { period in all.filter { period.contains($0.date) } } ?? all
        return shown.sorted { $0.date > $1.date }
    }
}

struct TransactionRow: View {
    @Environment(AppStore.self) private var store
    let transaction: FinancesKit.Transaction

    var body: some View {
        let category = store.snapshot?.category(transaction.categoryId)
        HStack(spacing: 12) {
            CategoryIcon(category: category)
            VStack(alignment: .leading) {
                Text(transaction.merchant)
                Text(PeriodLabel.date(transaction.date, .dateTime.month(.abbreviated).day()))
                    .font(.caption)
                    .foregroundStyle(.secondary)
            }
            Spacer()
            SignedChip(cents: transaction.amountCents, kind: category?.kind)
        }
    }
}

extension Snapshot {
    func category(_ id: String?) -> FinancesKit.Category? {
        categories.first { $0.id == id }
    }

    func account(_ id: String?) -> Account? {
        accounts.first { $0.id == id }
    }
}
