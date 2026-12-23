import FinancesKit
import SwiftUI

enum AccountChange {
    case keepByStatement, close
}

struct ConnectionAccountRow: View {
    let account: ConnectionAccount
    let change: (AccountChange) -> Void

    var body: some View {
        NavigationLink(value: Destination.account(account.id)) {
            HStack(spacing: 12) {
                Image(systemName: symbol)
                    .foregroundStyle(.tint)
                    .frame(width: 24)
                    .accessibilityHidden(true)
                VStack(alignment: .leading, spacing: 2) {
                    Text(account.name).lineLimit(2)
                    if let mask = account.mask {
                        Text(mask).font(.subheadline).foregroundStyle(.secondary).monospacedDigit()
                    }
                    if account.byStatement {
                        Label("By statement", systemImage: "doc.text")
                            .font(.subheadline)
                            .foregroundStyle(.secondary)
                    }
                    if account.notListed {
                        Label("Not listed by bank", systemImage: "circle.slash")
                            .font(.subheadline)
                            .foregroundStyle(.orange)
                    }
                }
                Spacer(minLength: 0)
                menu
            }
        }
    }

    @ViewBuilder
    private var menu: some View {
        if !account.byStatement || account.notListed {
            Menu {
                actions
            } label: {
                Image(systemName: "ellipsis")
                    .frame(width: 44, height: 44)
                    .contentShape(Rectangle())
            }
            .buttonStyle(.borderless)
            .accessibilityLabel("Actions for \(account.closeName)")
        }
    }

    @ViewBuilder
    private var actions: some View {
        if !account.byStatement {
            Button("Keep by statement", systemImage: "doc.text") { change(.keepByStatement) }
        }
        if account.notListed {
            Button("Close account", systemImage: "archivebox") { change(.close) }
        }
    }

    private var symbol: String {
        switch account.type {
        case "credit": "creditcard"
        case "investment": "chart.line.uptrend.xyaxis"
        default: "building.columns"
        }
    }
}
