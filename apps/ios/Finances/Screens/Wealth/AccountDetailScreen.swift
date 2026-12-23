import FinancesKit
import SwiftUI

struct AccountDetailScreen: View {
    let id: String
    @State private var view: AccountPageView?

    var body: some View {
        ScreenList {
            if let account = view?.account {
                Section {
                    Figure("Balance", text: account.balance)
                    Figure("Institution", text: account.institution)
                    Figure("Type", text: account.type)
                }
                Section {
                    DetailsDisclosure {
                        Figure("Subtype", text: account.subtype)
                        if let mask = account.mask { Figure("Ending", text: mask) }
                    }
                }
            } else if view != nil {
                EmptyLine(text: "Account not found")
            }
        }
        .navigationTitle(view?.account?.name ?? "")
        .navigationBarTitleDisplayMode(.inline)
        .loading($view, from: "account", with: IdParams(id))
    }
}
