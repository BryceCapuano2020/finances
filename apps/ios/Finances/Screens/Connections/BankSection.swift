import FinancesKit
import SwiftUI

enum BankAction {
    case toggle, review, web, resume, remove
}

struct BankSection: View {
    let bank: BankConnection
    let expanded: Bool
    let canLink: Bool
    let act: (BankAction) -> Void
    let account: (AccountChange, ConnectionAccount) -> Void

    var body: some View {
        Section {
            summary
            ForEach(bank.actions, id: \.self) { action(for: $0) }
            if expanded {
                ForEach(bank.accounts) { line in
                    ConnectionAccountRow(account: line) { account($0, line) }
                }
                if bank.canAdd {
                    link("Add account", "plus")
                }
                Button("Remove bank", systemImage: "trash", role: .destructive) { act(.remove) }
            }
        }
    }

    private var summary: some View {
        Button { act(.toggle) } label: {
            VStack(alignment: .leading, spacing: 8) {
                HStack(spacing: 12) {
                    VStack(alignment: .leading, spacing: 4) {
                        Text(bank.name).font(.headline)
                        ConnectionStatusLabel(status: bank.status, symbol: symbol)
                        if bank.newAccounts {
                            Label("New accounts", systemImage: "plus.circle")
                                .font(.subheadline)
                                .foregroundStyle(.tint)
                        }
                    }
                    Spacer(minLength: 0)
                    Image(systemName: expanded ? "chevron.up" : "chevron.down")
                        .font(.footnote.weight(.semibold))
                        .foregroundStyle(.tertiary)
                }
                FigureStrip {
                    Figure(bank.meta.label, text: bank.meta.value)
                    Figure("Accounts", text: bank.count)
                }
                if let fraction = bank.fraction {
                    ShareBar(fraction: fraction)
                }
            }
            .contentShape(Rectangle())
        }
        .foregroundStyle(.primary)
        .accessibilityHint(expanded ? "Hides accounts" : "Shows accounts")
        .swipeActions(edge: .trailing, allowsFullSwipe: false) {
            Button("Remove", systemImage: "trash", role: .destructive) { act(.remove) }
        }
        .contextMenu {
            Button("Remove bank", systemImage: "trash", role: .destructive) { act(.remove) }
        }
    }

    @ViewBuilder
    private func action(for name: String) -> some View {
        switch name {
        case "review": Button("Review", systemImage: "tray") { act(.review) }
        case "finish": Button("Finish linking", systemImage: "arrow.triangle.2.circlepath") { act(.review) }
        case "signin": link("Sign in", "key")
        case "reconnect": link("Reconnect", "arrow.clockwise")
        case "add": link("Add account", "plus.circle")
        case "resume": Button("Resume", systemImage: "play") { act(.resume) }
        case "remove": Button("Remove", systemImage: "trash", role: .destructive) { act(.remove) }
        default: EmptyView()
        }
    }

    private func link(_ title: String, _ symbol: String) -> some View {
        Button { act(.web) } label: {
            Label {
                Text(title).foregroundStyle(canLink ? AnyShapeStyle(.tint) : AnyShapeStyle(.secondary))
            } icon: {
                Image(systemName: symbol)
                    .foregroundStyle(canLink ? AnyShapeStyle(.tint) : AnyShapeStyle(.secondary))
            }
        }
        .disabled(!canLink)
    }

    private var symbol: String {
        switch bank.kind {
        case "synced": "checkmark.circle"
        case "gathering", "linking": "circle.dashed"
        case "ready": "tray"
        case "signin": "key"
        case "expires": "clock"
        case "down": "icloud.slash"
        case "paused": "pause.circle"
        default: "bolt.slash"
        }
    }
}
