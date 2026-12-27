import FinancesKit
import SwiftUI

struct ByAccountSection: View {
    let rows: [WealthView.Investments.Row]

    var body: some View {
        if !rows.isEmpty {
            Section {
                ForEach(rows, id: \.id) { row in
                    NavigationLink(value: Destination.account(row.id)) { line(row) }
                }
            } header: {
                SectionTitle("By account")
            }
            .id("byAccount")
        }
    }

    private func line(_ row: WealthView.Investments.Row) -> some View {
        VStack(alignment: .leading, spacing: 4) {
            Text(row.name)
            if let since = row.since {
                Text(since).font(.footnote).foregroundStyle(.secondary).monospacedDigit()
            }
            FlowLayout(spacing: 24) {
                Figure("Value", text: row.value)
                Figure(label: "Market change") { ArrowText(text: row.marketChange, arrow: row.marketArrow) }
                Figure("Return", text: row.return)
            }
            .frame(maxWidth: .infinity, alignment: .leading)
        }
        .accessibilityElement(children: .combine)
    }
}
