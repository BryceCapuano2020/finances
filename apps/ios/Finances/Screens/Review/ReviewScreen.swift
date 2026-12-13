import FinancesKit
import SwiftUI

struct ReviewScreen: View {
    @Environment(AppStore.self) private var store

    var body: some View {
        let queue = (store.snapshot?.transactions ?? []).filter { !$0.reviewed && !$0.pending }.sorted { $0.date > $1.date }
        ScreenList {
            Section {
                if queue.isEmpty { EmptyLine(text: "All reviewed") }
                ForEach(queue, id: \.id) { transaction in
                    NavigationLink(value: Destination.transaction(transaction.id)) {
                        TransactionRow(transaction: transaction)
                    }
                }
            }
        }
        .navigationTitle("Review")
    }
}
