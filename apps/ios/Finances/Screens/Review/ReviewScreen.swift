import FinancesKit
import SwiftUI

struct ReviewScreen: View {
    @Environment(AppStore.self) private var store

    @State private var queue: [FinancesKit.Transaction] = []

    var body: some View {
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
        .task(id: ScreenKey(store.snapshot)) {
            guard let snapshot = store.snapshot else { queue = []; return }
            queue = (try? await store.logic.reviewQueue(snapshot)) ?? []
        }
    }
}
