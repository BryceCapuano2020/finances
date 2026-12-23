import FinancesKit
import SwiftUI

struct ReviewScreen: View {
    @State private var view: RowsView?

    var body: some View {
        ScreenList {
            Section {
                if view?.rows.isEmpty == true { EmptyLine(text: "All reviewed") }
                ForEach(view?.rows ?? []) { row in
                    NavigationLink(value: Destination.transaction(row.id)) {
                        TransactionRow(row: row)
                    }
                }
            }
        }
        .navigationTitle("Review")
        .loading($view, from: "review")
    }
}
