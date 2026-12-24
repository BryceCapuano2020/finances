import Charts
import FinancesKit
import SwiftUI

struct WealthNetWorthChart: View {
    @Environment(\.dynamicTypeSize) private var typeSize
    let chart: WealthView.Chart
    @Binding var selected: Int?

    private static let drawnDays = 400

    private var indexes: [Int] {
        let count = chart.days.count
        let step = max(1, count / Self.drawnDays)
        var list = Array(stride(from: 0, to: count, by: step))
        if let last = list.last, last != count - 1 { list.append(count - 1) }
        return list
    }

    private var point: Int? {
        selected.map { min(max($0, 0), chart.days.count - 1) }
    }

    var body: some View {
        VStack(alignment: .leading, spacing: 12) {
            plot
            legend
        }
    }

    private var plot: some View {
        let indexes = indexes
        return Chart {
            ForEach(indexes.filter { $0 < chart.unsplit && chart.unsplit > 1 }, id: \.self) { index in
                AreaMark(x: .value("Day", index), yStart: .value("Zero", chart.zero), yEnd: .value("Net worth", chart.net[index]), series: .value("Area", "unsplit"))
                    .foregroundStyle(Color.secondary.opacity(0.22))
            }
            ForEach(chart.bands, id: \.key) { band in
                ForEach(indexes.filter { $0 >= chart.bandsFrom }, id: \.self) { index in
                    let at = index - chart.bandsFrom
                    AreaMark(x: .value("Day", index), yStart: .value("From", band.from[at]), yEnd: .value("To", band.to[at]), series: .value("Area", band.key))
                        .foregroundStyle(Self.color(band.key).opacity(0.22))
                    LineMark(x: .value("Day", index), y: .value("To", band.to[at]), series: .value("Line", band.key))
                        .foregroundStyle(Self.color(band.key))
                        .lineStyle(StrokeStyle(lineWidth: 1.5, lineJoin: .round))
                }
            }
            ForEach(indexes, id: \.self) { index in
                LineMark(x: .value("Day", index), y: .value("Net worth", chart.net[index]), series: .value("Line", "net"))
                    .foregroundStyle(Color.primary)
                    .lineStyle(StrokeStyle(lineWidth: 2, lineCap: .round, lineJoin: .round))
            }
            if chart.days.count == 1 {
                PointMark(x: .value("Day", 0), y: .value("Net worth", chart.net[0]))
                    .foregroundStyle(Color.primary)
                    .symbolSize(60)
            }
            RuleMark(y: .value("Zero", chart.zero))
                .foregroundStyle(Color.secondary.opacity(0.5))
            if let point {
                RuleMark(x: .value("Day", point))
                    .foregroundStyle(Color.secondary.opacity(0.5))
                ForEach(chart.bands.filter { _ in point >= chart.bandsFrom }, id: \.key) { band in
                    PointMark(x: .value("Day", point), y: .value("To", band.to[point - chart.bandsFrom]))
                        .foregroundStyle(Self.color(band.key))
                        .symbolSize(36)
                }
                PointMark(x: .value("Day", point), y: .value("Net worth", chart.net[point]))
                    .foregroundStyle(Color.primary)
                    .symbolSize(60)
                if typeSize >= .xxLarge {
                    RuleMark(x: .value("Day", point))
                        .foregroundStyle(.clear)
                        .annotation(position: .top, spacing: 0, overflowResolution: .init(x: .fit(to: .chart), y: .fit(to: .chart))) {
                            tip(point)
                        }
                }
            }
        }
        .chartXScale(domain: 0...max(chart.days.count - 1, 1))
        .chartYScale(domain: 0...1)
        .chartXAxis {
            AxisMarks(values: chart.xTicks.map(\.index)) { value in
                AxisValueLabel(anchor: anchor(value.as(Int.self)), collisionResolution: .disabled) {
                    if let tick = chart.xTicks.first(where: { $0.index == value.as(Int.self) }) { Text(tick.label) }
                }
            }
        }
        .chartYAxis {
            AxisMarks(position: .trailing, values: gridTicks.map(\.position)) { value in
                AxisGridLine()
                AxisValueLabel {
                    if let tick = gridTicks.first(where: { $0.position == value.as(Double.self) }) { Text(tick.label) }
                }
            }
        }
        .chartLegend(.hidden)
        .chartXSelection(value: $selected)
        .sensoryFeedback(.selection, trigger: point) { _, new in new != nil }
        .frame(height: 220)
        .dynamicTypeSize(...DynamicTypeSize.xxLarge)
        .accessibilityElement(children: .ignore)
        .accessibilityLabel(chart.spoken)
    }

    private var gridTicks: [WealthView.Chart.Tick] {
        let zero = chart.yTicks.firstIndex { abs($0.position - chart.zero) < 0.001 } ?? 0
        let step = max(1, (chart.yTicks.count + 2) / 4)
        return chart.yTicks.enumerated().filter { ($0.offset - zero) % step == 0 }.map(\.element)
    }

    private func anchor(_ index: Int?) -> UnitPoint {
        if index == chart.xTicks.first?.index { .topLeading }
        else if index == chart.xTicks.last?.index { .topTrailing }
        else { .top }
    }

    private func tip(_ index: Int) -> some View {
        VStack(alignment: .leading, spacing: 2) {
            Text(chart.days[index].date).foregroundStyle(Color(.secondaryLabel))
            ForEach(chart.breakdown(at: index)) { row in
                HStack(spacing: 6) {
                    Circle().fill(Self.color(row.key)).frame(width: 7, height: 7)
                    Text(row.name)
                    Spacer(minLength: 12)
                    Text(row.value).monospacedDigit().fontWeight(.semibold)
                }
            }
        }
        .font(.caption)
        .fixedSize()
        .padding(8)
        .wealthTip()
    }

    private var legend: some View {
        FlowLayout(spacing: 16) {
            ForEach(chart.columns.filter { $0.key != "net" }, id: \.key) { column in
                HStack(spacing: 6) {
                    Circle().fill(Self.color(column.key)).frame(width: 8, height: 8)
                    Text(column.name).foregroundStyle(.secondary)
                }
                .font(.footnote)
            }
        }
    }

    static func color(_ key: String) -> Color {
        switch key {
        case "cash": .blue
        case "investments": .orange
        case "other": .teal
        case "debt": .purple
        default: .primary
        }
    }
}
