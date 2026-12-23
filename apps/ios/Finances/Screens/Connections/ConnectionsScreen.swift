import FinancesKit
import SwiftUI

struct ConnectionsScreen: View {
    @State private var view: AccountsView?

    var body: some View {
        ScreenList {
            ForEach(view?.groups ?? [], id: \.title) { group in
                Section(group.title) {
                    ForEach(group.accounts) { AccountRow(account: $0) }
                }
            }
            if view?.groups.isEmpty == true { EmptyLine(text: "No connections") }
        }
        .navigationTitle("Connections")
        .navigationBarTitleDisplayMode(.inline)
        .loading($view, from: "accounts")
    }
}
