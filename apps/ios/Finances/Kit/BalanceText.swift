import FinancesKit
import SwiftUI

struct BalanceText: View {
    @Environment(AppStore.self) private var store
    let account: Account
    @State private var text = ""

    var body: some View {
        Text(text)
            .monospacedDigit()
            .task(id: "\(account.type) \(account.balanceCents)") { text = (try? await store.logic.balanceText(account)) ?? "" }
    }
}
