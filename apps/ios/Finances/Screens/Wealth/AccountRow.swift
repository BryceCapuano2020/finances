import FinancesKit
import SwiftUI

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
