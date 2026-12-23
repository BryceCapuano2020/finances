import FinancesKit
import SwiftUI

struct WealthScreen: View {
    @Environment(AppStore.self) private var store

    @State private var netWorth: Cents?
    @State private var accounts: [Account] = []

    var body: some View {
        ScreenList {
            if let netWorth {
                Section {
                    Figure("Net worth", cents: netWorth, style: .balance)
                }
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
        .task(id: ScreenKey(store.snapshot)) {
            guard let snapshot = store.snapshot else { netWorth = nil; accounts = []; return }
            let open = snapshot.accounts.filter { $0.closedOn == nil && $0.hidden != true }
            accounts = (try? await store.logic.listedAccounts(open)) ?? []
            netWorth = try? await store.logic.rooms(snapshot: snapshot, today: store.today).wealth.netWorthCents
        }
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
                BalanceText(account: account)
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
