import FinancesKit
import SwiftUI

struct NetWorthBreakdown: View {
    let chart: WealthView.Chart
    let index: Int

    var body: some View {
        let rows = chart.breakdown(at: index)
        HStack(alignment: .lastTextBaseline, spacing: 12) {
            if let net = rows.first {
                VStack(alignment: .leading, spacing: 2) {
                    Text(chart.days[index].date).font(.subheadline).foregroundStyle(.secondary)
                    Text(net.value).font(.headline)
                }
            }
            Spacer(minLength: 0)
            ForEach(rows.dropFirst()) { row in
                VStack(alignment: .leading, spacing: 2) {
                    HStack(spacing: 4) {
                        Circle().fill(WealthNetWorthChart.color(row.key)).frame(width: 7, height: 7)
                        Text(row.name).foregroundStyle(.secondary)
                    }
                    .font(.caption)
                    Text(row.value).font(.subheadline.weight(.semibold))
                }
                .frame(minWidth: 56, alignment: .leading)
            }
        }
        .monospacedDigit()
        .lineLimit(1)
        .minimumScaleFactor(0.6)
        .padding(.vertical, 4)
    }
}

struct WealthBreakdownRow: Identifiable {
    let key: String
    let name: String
    let value: String

    var id: String { key }
}

extension WealthView.Chart {
    func breakdown(at index: Int) -> [WealthBreakdownRow] {
        let all = zip(columns, days[index].short).compactMap { column, value in
            value.map { WealthBreakdownRow(key: column.key, name: column.name, value: $0) }
        }
        return all.filter { $0.key == "net" } + all.filter { $0.key != "net" }
    }
}
