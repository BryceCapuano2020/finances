import SwiftUI

struct SpendingScreen: View {
    @Environment(Navigator.self) private var navigator

    var body: some View {
        @Bindable var navigator = navigator
        Group {
            switch navigator.spendingPage {
            case .overview: OverviewScreen()
            case .transactions: TransactionsScreen()
            }
        }
        .navigationTitle("Spending")
        .toolbar {
            ToolbarItem(placement: .principal) {
                if let selecting = navigator.selecting {
                    Text(selecting).font(.headline)
                } else {
                    Picker("Page", selection: $navigator.spendingPage) {
                        Text("Overview").tag(SpendingPage.overview)
                        Text("Transactions").tag(SpendingPage.transactions)
                    }
                    .pickerStyle(.segmented)
                }
            }
        }
        .navigationBarTitleDisplayMode(.inline)
    }
}
