import FinancesKit
import SwiftUI

struct AccountDetailScreen: View {
    @Environment(AppStore.self) private var store
    @Environment(SideData.self) private var side
    @Environment(\.dismiss) private var dismiss
    let id: String
    @State private var shown: String?
    @State private var view: AccountPageView?
    @State private var opened: Opened?
    @State private var renaming: RenamedAccount?
    @State private var returnsRange = UserDefaults.standard.string(forKey: "accountRange") ?? "1Y"
    @State private var openHoldings = Set([UserDefaults.standard.string(forKey: "accountHolding")].compactMap(\.self))
    @State private var scroll = UserDefaults.standard.string(forKey: "accountScroll")
    @State private var closing = false
    @State private var launch = launchState("accountState")
    @State private var asksRename = UserDefaults.standard.bool(forKey: "accountRename")

    private struct Opened: Identifiable {
        let id: String
    }

    private struct Reading: Hashable {
        let reads: [SideRead]
        let settled: Bool
    }

    private var params: AccountParams {
        AccountParams(id: shown ?? id, returnsRange: returnsRange, demo: store.demo).filled(side, for: store)
    }

    var body: some View {
        ScrollViewReader { proxy in
            ScreenList {
                if let account = view?.account {
                    header(account)
                    chart(account)
                    HoldingsSection(holdings: account.holdings, note: account.holdingsNote, opened: $openHoldings)
                    if let returns = account.returns {
                        ReturnsSection(returns: returns, range: $returnsRange)
                    }
                    transactions(account)
                    AccountHistorySection(history: account.history, failed: side.texts["changes-\(shown ?? id)Error"] != nil)
                } else if view == nil, store.hasData || store.sync == .syncing {
                    ProgressView().frame(maxWidth: .infinity)
                } else {
                    EmptyLine(text: "Account not found")
                }
            }
            .wealthListLook()
            .refreshable {
                await store.load(demo: store.demo)
                await side.refresh(view?.reads ?? [], from: store)
            }
            .launchScroll(proxy, to: $scroll, ready: view?.account != nil)
        }
        .navigationTitle(view?.account?.name ?? "")
        .navigationBarTitleDisplayMode(.inline)
        .toolbar {
            if let account = view?.account {
                ToolbarItem(placement: .topBarTrailing) {
                    Button("Rename", systemImage: "pencil") { rename(account) }
                }
            }
        }
        .loading($view, from: "account", with: params)
        .task(id: Reading(reads: view?.reads ?? [], settled: store.sync == .idle)) {
            await side.refresh(view?.reads ?? [], from: store)
        }
        .onChange(of: view) { settle() }
        .renaming($renaming, limit: view?.account?.maxName ?? 0)
        .sheet(item: $opened) { TransactionSheet(id: $0.id) }
        .sheet(isPresented: $closing) { CloseAccountSheet(id: shown ?? id) }
    }

    private func settle() {
        guard let view else { return }
        if let movedTo = view.movedTo {
            shown = movedTo
        } else if let account = view.account {
            if let asked = launch, account.closable {
                launch = nil
                Task {
                    try? await Task.sleep(for: asked == "close" ? .milliseconds(500) : .seconds(4))
                    if asked == "close" { closing = true } else { try? await store.closeImported(account.id) }
                }
            }
            if asksRename {
                asksRename = false
                Task {
                    try? await Task.sleep(for: .milliseconds(500))
                    rename(account)
                }
            }
        } else {
            dismiss()
        }
    }

    private func rename(_ account: AccountPageView.Page) {
        renaming = RenamedAccount(id: account.id, name: account.name)
    }

    private func header(_ account: AccountPageView.Page) -> some View {
        Section {
            HStack(spacing: 12) {
                AccountLogo(logo: account.logo, initials: account.initials, venmo: account.venmo, size: 44)
                Figure(account.balanceLabel, text: account.balance)
            }
            LabeledContent("Institution", value: account.institution)
            LabeledContent("Type", value: account.type)
            if let closed = account.closed {
                LabeledContent("Closed", value: closed)
            } else {
                LabeledContent("Updated") { AccountAgeMark(age: account.age) }
            }
            if account.closable {
                Button("Close account", systemImage: "xmark.circle") { closing = true }
            }
            if account.statement == "kept" {
                Label("By statement", systemImage: "doc.text")
            } else if account.statement == "offer" {
                Button("Keep by statement", systemImage: "doc.text") {
                    Task { try? await store.keepByStatement(account.id) }
                }
            }
        }
    }

    @ViewBuilder private func chart(_ account: AccountPageView.Page) -> some View {
        if account.spark.count > 1 {
            Section {
                VStack(alignment: .leading, spacing: 8) {
                    Text("Last 90 days").font(.subheadline).foregroundStyle(.secondary)
                    WealthSparkline(values: account.spark, label: account.sparkLabel ?? "")
                        .frame(height: 120)
                }
                .padding(.vertical, 4)
            }
        }
    }

    @ViewBuilder private func transactions(_ account: AccountPageView.Page) -> some View {
        Section {
            if account.days.isEmpty {
                EmptyLine(text: "No transactions")
            }
            NavigationLink("All transactions") {
                AccountTransactionsScreen(id: account.id, accountIds: account.accountIds)
            }
        } header: {
            SectionTitle("Transactions")
        }
        ForEach(account.days, id: \.key) { day in
            AccountDaySection(day: day) { opened = Opened(id: $0) }
        }
    }
}
