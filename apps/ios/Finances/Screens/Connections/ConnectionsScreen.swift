import FinancesKit
import SwiftUI

struct ConnectionsScreen: View {
    @Environment(AppStore.self) private var store

    var body: some View {
        let accounts = store.snapshot?.accounts ?? []
        ScreenList {
            ForEach(Array(Set(accounts.map(\.institution))).sorted(), id: \.self) { institution in
                Section(institution) {
                    ForEach(accounts.filter { $0.institution == institution }, id: \.id) { AccountRow(account: $0) }
                }
            }
            if accounts.isEmpty { EmptyLine(text: "No connections") }
        }
        .navigationTitle("Connections")
        .navigationBarTitleDisplayMode(.inline)
    }
}
