import FinancesKit
import SwiftUI

struct WealthScreen: View {
    @State private var view: WealthView?

    var body: some View {
        ScreenList {
            if let view {
                Section {
                    Figure("Net worth", text: view.netWorth)
                }
            }
            ForEach(view?.groups ?? [], id: \.title) { group in
                Section(group.title) {
                    ForEach(group.accounts) { AccountRow(account: $0) }
                }
            }
        }
        .navigationTitle("Wealth")
        .loading($view, from: "wealth")
    }
}

struct AccountRow: View {
    let account: AccountLine

    var body: some View {
        NavigationLink(value: Destination.account(account.id)) {
            HStack {
                VStack(alignment: .leading) {
                    Text(account.name)
                    Text(account.institution).font(.caption).foregroundStyle(.secondary)
                }
                Spacer()
                Text(account.balance).monospacedDigit()
            }
        }
    }
}
