import FinancesKit
import SwiftUI

struct InvestmentsSection: View {
    @Environment(\.dynamicTypeSize) private var typeSize
    let investments: WealthView.Investments
    @Binding var range: String
    @Binding var point: Int?

    private var columns: [GridItem] {
        Array(repeating: GridItem(.flexible(), alignment: .topLeading), count: typeSize >= .xxLarge ? 1 : 2)
    }

    var body: some View {
        Section {
            VStack(alignment: .leading, spacing: 12) {
                if let error = investments.error {
                    ErrorLine(text: error)
                }
                LazyVGrid(columns: columns, alignment: .leading, spacing: 8) {
                    ForEach(investments.tiles, id: \.label) { tile in
                        VStack(alignment: .leading, spacing: 0) {
                            Figure(tile.label, text: tile.value)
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
            SectionTitle(title: "Performance") {
                if let since = investments.since {
                    Text(since).foregroundStyle(.secondary)
                }
            }
        }
    }
}
