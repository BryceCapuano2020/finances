import Charts
import SwiftUI

struct WealthSparkline: View {
    let values: [Int?]
    let label: String

    private struct Spot: Identifiable {
        let id: Int
        let run: Int
        let cents: Int
    }

    private var spots: [Spot] {
        var run = 0
        return values.enumerated().compactMap { index, cents in
            guard let cents else {
                run += 1
                return nil
            }
            return Spot(id: index, run: run, cents: cents)
        }
    }

    var body: some View {
        let spots = spots
        let alone = Dictionary(grouping: spots, by: \.run).values.filter { $0.count == 1 }.flatMap { $0 }
        Chart {
            ForEach(spots) { spot in
                LineMark(x: .value("Day", spot.id), y: .value("Balance", spot.cents), series: .value("Run", spot.run))
                    .foregroundStyle(Color.accentColor)
                    .lineStyle(StrokeStyle(lineWidth: 1.5, lineCap: .round, lineJoin: .round))
            }
            ForEach(alone) { spot in
                PointMark(x: .value("Day", spot.id), y: .value("Balance", spot.cents))
                    .foregroundStyle(Color.accentColor)
                    .symbolSize(8)
            }
        }
        .chartXScale(domain: 0...max(values.count - 1, 1))
        .chartYScale(domain: .automatic(includesZero: false))
        .chartXAxis(.hidden)
        .chartYAxis(.hidden)
        .chartLegend(.hidden)
        .accessibilityElement(children: .ignore)
        .accessibilityLabel(label)
    }
}
