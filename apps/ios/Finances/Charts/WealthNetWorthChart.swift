import Charts
import FinancesKit
import SwiftUI

struct WealthNetWorthChart: View {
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
                    .accessibilityHidden(true)
            }
            ForEach(chart.bands, id: \.key) { band in
                ForEach(indexes.filter { $0 >= chart.bandsFrom }, id: \.self) { index in
                    let at = index - chart.bandsFrom
                    AreaMark(x: .value("Day", index), yStart: .value("From", band.from[at]), yEnd: .value("To", band.to[at]), series: .value("Area", band.key))
                        .foregroundStyle(Self.color(band.key).opacity(0.22))
                        .accessibilityHidden(true)
                    LineMark(x: .value("Day", index), y: .value("To", band.to[at]), series: .value("Line", band.key))
                        .foregroundStyle(Self.color(band.key))
                        .lineStyle(StrokeStyle(lineWidth: 1.5, lineJoin: .round))
                        .accessibilityHidden(true)
                }
            }
            ForEach(indexes, id: \.self) { index in
                LineMark(x: .value("Day", index), y: .value("Net worth", chart.net[index]), series: .value("Line", "net"))
                    .foregroundStyle(Color.primary)
                    .lineStyle(StrokeStyle(lineWidth: 2, lineCap: .round, lineJoin: .round))
                    .accessibilityLabel(chart.days[index].date)
                    .accessibilityValue(spoken(index))
            }
            if chart.days.count == 1 {
                PointMark(x: .value("Day", 0), y: .value("Net worth", chart.net[0]))
                    .foregroundStyle(Color.primary)
                    .symbolSize(60)
            }
            RuleMark(y: .value("Zero", chart.zero))
                .foregroundStyle(Color.secondary.opacity(0.5))
                .accessibilityHidden(true)
            if let point {
                RuleMark(x: .value("Day", point))
                    .foregroundStyle(Color.secondary.opacity(0.5))
                    .annotation(position: .top, spacing: 0, overflowResolution: .init(x: .fit(to: .chart), y: .fit(to: .chart))) {
                        tip(point)
                    }
                PointMark(x: .value("Day", point), y: .value("Net worth", chart.net[point]))
                    .foregroundStyle(Color.primary)
                    .symbolSize(60)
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
            AxisMarks(position: .trailing, values: chart.yTicks.map(\.position)) { value in
                AxisGridLine()
                AxisValueLabel {
                    if let tick = chart.yTicks.first(where: { $0.position == value.as(Double.self) }) { Text(tick.label) }
                }
            }
        }
        .chartLegend(.hidden)
        .chartXSelection(value: $selected)
        .sensoryFeedback(.selection, trigger: point) { _, new in new != nil }
        .frame(height: 220)
        .dynamicTypeSize(...DynamicTypeSize.xxLarge)
        .accessibilityLabel(chart.label)
    }

    private func anchor(_ index: Int?) -> UnitPoint {
        if index == chart.xTicks.first?.index { .topLeading }
        else if index == chart.xTicks.last?.index { .topTrailing }
        else { .top }
    }

    private func rows(_ index: Int) -> [(key: String, name: String, value: String)] {
        let day = chart.days[index]
        let all = zip(chart.columns, day.values).compactMap { column, value in
            value.map { (column.key, column.name, $0) }
        }
        return all.filter { $0.0 == "net" } + all.filter { $0.0 != "net" }
    }

    private func spoken(_ index: Int) -> String {
        rows(index).map { "\($0.name) \($0.value)" }.joined(separator: ", ")
    }

    private func tip(_ index: Int) -> some View {
        VStack(alignment: .leading, spacing: 2) {
            Text(chart.days[index].date).foregroundStyle(.secondary)
            ForEach(rows(index), id: \.key) { row in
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
        .background(.regularMaterial, in: RoundedRectangle(cornerRadius: 10))
    }

    private var legend: some View {
        FlowLayout(spacing: 16) {
            ForEach(chart.columns, id: \.key) { column in
                VStack(alignment: .leading, spacing: 2) {
                    HStack(spacing: 6) {
                        Circle().fill(Self.color(column.key)).frame(width: 8, height: 8)
                        Text(column.name).foregroundStyle(.secondary)
                    }
                    if let value = column.value {
                        Text(value).monospacedDigit().fontWeight(.medium)
                    }
                }
                .font(.footnote)
                .accessibilityElement(children: .combine)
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
