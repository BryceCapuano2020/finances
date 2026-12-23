import Charts
import FinancesKit
import SwiftUI

struct WealthInvestmentChart: View {
    let chart: WealthView.Investments.Chart
    @Binding var selected: Int?

    private var index: Int? {
        guard let selected else { return nil }
        return chart.points.indices.min { abs(chart.points[$0].day - selected) < abs(chart.points[$1].day - selected) }
    }

    private var lastDay: Int {
        max(chart.points.last?.day ?? 0, chart.reference.last?.day ?? 0, 1)
    }

    var body: some View {
        VStack(alignment: .leading, spacing: 12) {
            plot
            FlowLayout(spacing: 16) {
                ForEach(Array(chart.legend.enumerated()), id: \.offset) { offset, name in
                    HStack(spacing: 6) {
                        Circle().fill(offset == 0 ? Color.accentColor : .secondary).frame(width: 8, height: 8)
                        Text(name).foregroundStyle(.secondary)
                    }
                    .font(.footnote)
                }
            }
        }
    }

    private var plot: some View {
        Chart {
            ForEach(chart.points, id: \.day) { point in
                AreaMark(x: .value("Day", point.day), yStart: .value("Low", chart.low), yEnd: .value("Portfolio", Double(point.cents)), series: .value("Area", "portfolio"))
                    .foregroundStyle(Color.accentColor.opacity(0.12))
                    .accessibilityHidden(true)
            }
            ForEach(chart.reference, id: \.day) { point in
                LineMark(x: .value("Day", point.day), y: .value("SPY", Double(point.cents)), series: .value("Line", "reference"))
                    .foregroundStyle(Color.secondary)
                    .lineStyle(StrokeStyle(lineWidth: 1.5))
                    .accessibilityHidden(true)
            }
            ForEach(Array(chart.points.enumerated()), id: \.offset) { offset, point in
                LineMark(x: .value("Day", point.day), y: .value("Portfolio", Double(point.cents)), series: .value("Line", "portfolio"))
                    .foregroundStyle(Color.accentColor)
                    .lineStyle(StrokeStyle(lineWidth: 2, lineCap: .round, lineJoin: .round))
                    .accessibilityLabel(chart.tips[offset].date)
                    .accessibilityValue(chart.tips[offset].value)
            }
            if chart.points.count == 1 {
                PointMark(x: .value("Day", chart.points[0].day), y: .value("Portfolio", Double(chart.points[0].cents)))
                    .foregroundStyle(Color.accentColor)
                    .symbolSize(60)
            }
            if let index {
                RuleMark(x: .value("Day", chart.points[index].day))
                    .foregroundStyle(Color.secondary.opacity(0.5))
                    .annotation(position: .top, spacing: 0, overflowResolution: .init(x: .fit(to: .chart), y: .fit(to: .chart))) {
                        tip(chart.tips[index])
                    }
                PointMark(x: .value("Day", chart.points[index].day), y: .value("Portfolio", Double(chart.points[index].cents)))
                    .foregroundStyle(Color.accentColor)
                    .symbolSize(60)
            }
        }
        .chartXScale(domain: 0...lastDay)
        .chartYScale(domain: chart.low...max(chart.high, chart.low + 1))
        .chartXAxis {
            AxisMarks(values: chart.xTicks.map(\.day)) { value in
                let day = value.as(Int.self)
                AxisValueLabel(
                    anchor: day == chart.xTicks.first?.day ? .topLeading : day == chart.xTicks.last?.day ? .topTrailing : .top,
                    collisionResolution: .disabled
                ) {
                    if let tick = chart.xTicks.first(where: { $0.day == day }) { Text(tick.label) }
                }
            }
        }
        .chartYAxis {
            AxisMarks(position: .trailing, values: chart.yTicks.map(\.cents)) { value in
                AxisGridLine()
                AxisValueLabel {
                    if let tick = chart.yTicks.first(where: { $0.cents == value.as(Double.self) }) { Text(tick.label) }
                }
            }
        }
        .chartLegend(.hidden)
        .chartXSelection(value: $selected)
        .sensoryFeedback(.selection, trigger: index) { _, new in new != nil }
        .frame(height: 180)
        .dynamicTypeSize(...DynamicTypeSize.xxLarge)
        .accessibilityLabel(chart.label)
    }

    private func tip(_ tip: WealthView.Investments.Chart.Tip) -> some View {
        VStack(alignment: .leading, spacing: 2) {
            Text(tip.date).foregroundStyle(.secondary)
            HStack(spacing: 12) {
                Text("Portfolio")
                Spacer(minLength: 0)
                Text(tip.value).monospacedDigit().fontWeight(.semibold)
            }
            if let reference = tip.reference {
                HStack(spacing: 12) {
                    Text("SPY")
                    Spacer(minLength: 0)
                    Text(reference).monospacedDigit()
                }
                .foregroundStyle(.secondary)
            }
        }
        .font(.caption)
        .fixedSize()
        .padding(8)
        .background(.regularMaterial, in: RoundedRectangle(cornerRadius: 10))
    }
}
