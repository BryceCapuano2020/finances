import FinancesKit
import SwiftUI

struct AccountDetailScreen: View {
    @Environment(AppStore.self) private var store
    let id: String

    var body: some View {
        let account = store.snapshot?.account(id)
        ScreenList {
            if let account {
                Section {
                    Figure("Balance", cents: account.balanceCents, style: .balance)
                    Figure("Institution", text: account.institution)
                    Figure("Type", text: account.type.title)
                }
                Section {
                    DetailsDisclosure {
                        Figure("Subtype", text: account.subtype)
                        if let mask = account.mask { Figure("Ending", text: mask) }
                    }
                }
            } else {
                EmptyLine(text: "Account not found")
            }
        }
        .navigationTitle(account?.name ?? "")
        .navigationBarTitleDisplayMode(.inline)
    }
}
