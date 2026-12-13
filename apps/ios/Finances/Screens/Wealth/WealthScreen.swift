import FinancesKit
import SwiftUI

struct WealthScreen: View {
    @Environment(AppStore.self) private var store

    var body: some View {
        let accounts = (store.snapshot?.accounts ?? []).filter { $0.closedOn == nil && $0.hidden != true }
        ScreenList {
            Section {
                Figure("Net worth", cents: accounts.reduce(0) { $0 + $1.balanceCents })
            }
            ForEach(AccountType.allCases, id: \.self) { type in
                let group = accounts.filter { $0.type == type }
                if !group.isEmpty {
                    Section(type.title) {
                        ForEach(group, id: \.id) { AccountRow(account: $0) }
                    }
                }
            }
        }
        .navigationTitle("Wealth")
    }
}

struct AccountRow: View {
    let account: Account

    var body: some View {
        NavigationLink(value: Destination.account(account.id)) {
            HStack {
                VStack(alignment: .leading) {
                    Text(account.name)
                    Text(account.institution).font(.caption).foregroundStyle(.secondary)
                }
                Spacer()
                MoneyText(cents: account.balanceCents, style: .dollars)
            }
        }
    }
}

extension AccountType: @retroactive CaseIterable {
    public static let allCases: [AccountType] = [.cash, .credit, .investment, .loan, .other]

    var title: String {
        switch self {
        case .cash: "Cash"
        case .credit: "Credit"
        case .investment: "Investments"
        case .loan: "Loans"
        case .other: "Other"
        }
    }
}
