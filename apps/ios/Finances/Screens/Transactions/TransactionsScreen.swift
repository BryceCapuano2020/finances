import FinancesKit
import SwiftUI

struct TransactionsScreen: View {
    @Environment(PeriodState.self) private var periods
    @State private var view: RowsView?

    var body: some View {
        ScreenList {
            Section { PeriodBar() }
            Section {
                if view?.rows.isEmpty == true { EmptyLine(text: "No transactions") }
                ForEach(view?.rows ?? []) { row in
                    NavigationLink(value: Destination.transaction(row.id)) {
                        TransactionRow(row: row)
                    }
                }
            }
        }
        .loading($view, from: "transactions", with: periods.period.map(PeriodParams.init))
    }
}

struct TransactionRow: View {
    let row: Row

    var body: some View {
        HStack(spacing: 12) {
            CategoryIcon(category: row.category)
            VStack(alignment: .leading) {
                Text(row.title)
                Text(PeriodLabel.date(row.date, .dateTime.month(.abbreviated).day()))
                    .font(.caption)
                    .foregroundStyle(.secondary)
            }
            Spacer()
            SignedChip(amount: row.amount)
        }
    }
}
