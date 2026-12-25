import FinancesKit
import SwiftUI

struct InvestmentsSection: View {
    let investments: WealthView.Investments
    @Binding var range: String
    @Binding var point: Int?

    var body: some View {
        Section {
            VStack(alignment: .leading, spacing: 12) {
                if let error = investments.error {
                    ErrorLine(text: error)
                }
                FigureGrid(columns: 2) {
                    ForEach(investments.tiles, id: \.label) { tile in
                        VStack(alignment: .leading, spacing: 0) {
                            Figure(label: tile.label) { ArrowText(text: tile.value, arrow: tile.arrow) }
                            if let sub = tile.sub {
                                Text(sub).font(.footnote).foregroundStyle(.secondary).monospacedDigit()
                            }
                        }
                        .accessibilityElement(children: .combine)
                    }
                }
                if !investments.ranges.isEmpty {
                    Picker("Investment range", selection: $range) {
                        ForEach(investments.ranges, id: \.value) { Text($0.value).tag($0.value) }
                    }
                    .pickerStyle(.segmented)
                }
                if let chart = investments.chart {
                    WealthInvestmentChart(chart: chart, selected: $point)
                }
            }
            .padding(.vertical, 4)
        } header: {
            if let since = investments.since {
                Text(since).textCase(nil).monospacedDigit()
            }
        }
    }
}
