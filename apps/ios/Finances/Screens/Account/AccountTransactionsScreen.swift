import FinancesKit
import SwiftUI

struct AccountDaySection: View {
    let day: AccountPageView.Day
    let open: (String) -> Void

    var body: some View {
        Section {
            ForEach(day.rows) { row in
                Button {
                    open(row.id)
                } label: {
                    TransactionRow(row: row)
                        .foregroundStyle(.primary)
                        .contentShape(Rectangle())
                }
                .buttonStyle(.plain)
            }
        } header: {
            HStack {
                Text(day.title)
                Spacer()
                if let total = day.total {
                    Text(total.text)
                        .monospacedDigit()
                        .foregroundStyle(total.tone == nil ? Color.secondary : total.tone.color)
                }
            }
            .font(.subheadline.weight(.semibold))
            .foregroundStyle(.secondary)
            .textCase(nil)
        }
    }
}

struct AccountTransactionsScreen: View {
    @Environment(AppStore.self) private var store
    @Environment(\.dismiss) private var dismiss
    let id: String
    let accountIds: [String]
    @State private var view: AccountPageView?
    @State private var shown: String?
    @State private var opened: Opened?
    @State private var older = Older.more
    @State private var pages = 0

    private enum Older { case more, done, failed }

    private struct Opened: Identifiable {
        let id: String
    }

    var body: some View {
        ScreenList {
            if let account = view?.account {
                if account.days.isEmpty, older == .done || store.demo {
                    EmptyLine(text: "No transactions")
                }
                ForEach(account.days, id: \.key) { day in
                    AccountDaySection(day: day) { opened = Opened(id: $0) }
                }
                footer
            } else if view == nil, store.hasData || store.sync == .syncing {
                ProgressView().frame(maxWidth: .infinity)
            } else {
                EmptyLine(text: "Account not found")
            }
        }
        .wealthListLook()
        .navigationTitle(view?.account?.name ?? "")
        .navigationBarTitleDisplayMode(.inline)
        .loading($view, from: "account", with: AccountParams(id: shown ?? id, all: true, demo: store.demo))
        .onChange(of: view) {
            if let movedTo = view?.movedTo {
                shown = movedTo
            } else if view != nil, view?.account == nil {
                dismiss()
            }
        }
        .sheet(item: $opened) { TransactionSheet(id: $0.id) }
    }

    @ViewBuilder private var footer: some View {
        if !store.demo, older == .more {
            ProgressView()
                .frame(maxWidth: .infinity)
                .id("older \(pages)")
                .task(id: pages) { await loadOlder() }
        } else if older == .failed {
            Button("Load older transactions") { older = .more }
                .frame(maxWidth: .infinity)
        }
    }

    private func loadOlder() async {
        var query = TransactionsQuery()
        query.accountIds = accountIds
        do {
            switch try await store.loadOlder(query) {
            case true?: pages += 1
            case false?: older = .done
            case nil: break
            }
        } catch {
            if !Task.isCancelled { older = .failed }
        }
    }
}
