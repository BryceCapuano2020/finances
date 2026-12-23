import FinancesKit
import SwiftUI

struct TransactionsScreen: View {
    @Environment(AppStore.self) private var store
    @Environment(PeriodState.self) private var periods
    @State private var rows: [FinancesKit.Transaction] = []

    var body: some View {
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
        .task(id: ScreenKey(store.snapshot, periods.period)) {
            guard let snapshot = store.snapshot, let period = periods.period else { rows = []; return }
            rows = (try? await store.logic.transactions(snapshot, in: period)) ?? []
        }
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
