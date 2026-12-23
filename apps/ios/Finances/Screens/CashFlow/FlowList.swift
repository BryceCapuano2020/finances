import FinancesKit
import SwiftUI

struct FlowList: View {
    let rows: [CashFlowView.Row]
    let averageLabel: String
    let compare: Bool
    let tap: (CashFlowView.Row) -> Void

    var body: some View {
        ForEach(rows) { row in
            Button { tap(row) } label: { line(row) }
                .buttonStyle(.plain)
                .disabled(row.opens == nil)
                .accessibilityValue(row.opens == "group" ? (row.open ? "Expanded" : "Collapsed") : "")
        }
    }

    private func line(_ row: CashFlowView.Row) -> some View {
        VStack(alignment: .leading, spacing: 6) {
            ViewThatFits(in: .horizontal) {
                HStack(spacing: 8) {
                    Text(row.name).lineLimit(1)
                    Spacer(minLength: 0)
                    Text(row.value).monospacedDigit()
                }
                VStack(alignment: .leading, spacing: 2) {
                    Text(row.name)
                    Text(row.value).monospacedDigit()
                }
            }
            ShareBar(fraction: row.fraction, color: row.color.shade)
            if compare {
                FigureStrip {
                    Figure(averageLabel, text: row.average ?? "-")
                    Figure("Avg by today", text: row.usual ?? "-")
                    Figure("Change", text: row.change ?? "-")
                }
            }
        }
        .padding(.leading, row.child ? 24 : 0)
        .frame(maxWidth: .infinity, minHeight: 44, alignment: .leading)
        .contentShape(Rectangle())
    }
}
