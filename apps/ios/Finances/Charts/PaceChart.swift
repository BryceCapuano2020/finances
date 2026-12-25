import Charts
import FinancesKit
import SwiftUI

struct PaceChart: View {
    let chart: OverviewView.Chart
    @Binding var selected: Int?

    private struct Spot: Identifiable {
        let index: Int
        let cents: Int
        var id: Int { index }
    }

    private var from: Int { max(0, min(chart.first - 1, chart.line.count - 1)) }
    private var last: Int { max(chart.current.count, chart.reference.count, (chart.projected?.count ?? 0) + chart.line.count - 1, 2) - 1 }

    private func spots(_ values: [Int], offset: Int = 0) -> [Spot] {
        values.enumerated().map { Spot(index: $0.offset + offset, cents: $0.element) }.filter { $0.index >= from }
    }

    private var point: OverviewView.Chart.Point? {
        guard let selected else { return nil }
        let index = min(max(selected, chart.first), last)
        return chart.points.first { $0.index == index }
    }

    var body: some View {
        if chart.waiting {
            ProgressView().frame(maxWidth: .infinity, minHeight: 200)
        } else {
            plot
        }
    }

    private var plot: some View {
        Chart {
            ForEach(spots(chart.reference)) { spot in
                LineMark(x: .value("Day", spot.index), y: .value(chart.referenceName, spot.cents), series: .value("Line", "reference"))
                    .foregroundStyle(Color.secondary.opacity(0.7))
                    .lineStyle(StrokeStyle(lineWidth: 1.5))
                    .accessibilityHidden(true)
            }
            ForEach(spots(chart.projected ?? [], offset: chart.line.count - 1)) { spot in
                LineMark(x: .value("Day", spot.index), y: .value("Projected", spot.cents), series: .value("Line", "projected"))
                    .foregroundStyle(Color.brand)
                    .lineStyle(StrokeStyle(lineWidth: 2, dash: [2, 4]))
                    .accessibilityHidden(true)
            }
            ForEach(spots(chart.line)) { spot in
                LineMark(x: .value("Day", spot.index), y: .value("Spent", spot.cents), series: .value("Line", "spent"))
                    .foregroundStyle(Color.brand)
                    .lineStyle(StrokeStyle(lineWidth: 2.5, lineCap: .round, lineJoin: .round))
                    .accessibilityLabel(spoken(spot.index)?.date ?? "")
                    .accessibilityValue(spoken(spot.index)?.value ?? "")
            }
            if let plan = chart.planCents, chart.mode != "difference" {
                RuleMark(y: .value("Plan", plan))
                    .foregroundStyle(Color.primary.opacity(0.55))
                    .lineStyle(StrokeStyle(lineWidth: 1, dash: [7, 4]))
                    .accessibilityHidden(true)
            }
            if chart.mode == "difference" {
                RuleMark(y: .value("Even", 0))
                    .foregroundStyle(Color.secondary)
                    .accessibilityHidden(true)
            }
            if chart.partial, let end = chart.line.last, selected == nil {
                PointMark(x: .value("Day", chart.line.count - 1), y: .value("Spent", end))
                    .foregroundStyle(Color.brand)
                    .symbolSize(70)
                    .annotation(position: todayPosition, spacing: 2, overflowResolution: .init(x: .fit(to: .chart), y: .fit(to: .chart))) {
                        Text("Today").font(.caption2).foregroundStyle(.secondary)
                    }
                    .accessibilityHidden(true)
            }
            if let point { marker(point) }
        }
        .chartXScale(domain: from...max(last, from + 1))
        .chartYScale(domain: chart.low...max(chart.high, chart.low + 1))
        .chartXAxis {
            AxisMarks(values: chart.xTicks.map(\.index)) { value in
                AxisValueLabel(
                    anchor: value.as(Int.self) == chart.xTicks.first?.index ? .topLeading : .top,
                    collisionResolution: .greedy
                ) {
                    if let tick = chart.xTicks.first(where: { $0.index == value.as(Int.self) }) { Text(tick.label) }
                }
            }
        }
        .chartYAxis {
            AxisMarks(position: .trailing, values: chart.yTicks.map(\.cents)) { value in
                AxisGridLine()
                AxisValueLabel {
                    if let tick = chart.yTicks.first(where: { $0.cents == value.as(Int.self) }) { Text(tick.label) }
                }
            }
        }
        .chartBackground { proxy in shading(proxy) }
        .chartOverlay(alignment: .topLeading) { _ in sides }
        .overlay(alignment: .top) {
            if let note = chart.note {
                Text(note).font(.caption).foregroundStyle(.secondary)
            }
        }
        .chartXSelection(value: $selected)
        .sensoryFeedback(.selection, trigger: point?.index) { _, new in new != nil }
        .frame(height: 200)
        .dynamicTypeSize(...DynamicTypeSize.xxLarge)
        .accessibilityElement(children: .ignore)
        .accessibilityLabel(chart.spoken ?? chart.label)
    }

    private func shading(_ proxy: ChartProxy) -> some View {
        GeometryReader { geometry in
            if let anchor = proxy.plotFrame, let low = corner(proxy, x: from, y: chart.low),
               let high = corner(proxy, x: last, y: chart.high) {
                let origin = geometry[anchor].origin
                ForEach(Array(chart.shade.enumerated()), id: \.offset) { _, area in
                    outline(area, from: low, to: high)
                        .offset(x: origin.x, y: origin.y)
                        .fill((area.under ? Color.green : Color.secondary).opacity(0.14))
                }
            }
        }
        .accessibilityHidden(true)
    }

    private func corner(_ proxy: ChartProxy, x: Int, y: Double) -> CGPoint? {
        guard let across = proxy.position(forX: x), let down = proxy.position(forY: y) else { return nil }
        return CGPoint(x: across, y: down)
    }

    private func outline(_ area: OverviewView.Chart.Shade, from low: CGPoint, to high: CGPoint) -> Path {
        let days = Double(max(last - from, 1))
        let cents = max(chart.high - chart.low, 1)
        let points: [CGPoint] = area.points.map { point in
            let across: Double = (point.index - Double(from)) / days
            let up: Double = (point.cents - chart.low) / cents
            return CGPoint(x: low.x + CGFloat(across) * (high.x - low.x), y: low.y + CGFloat(up) * (high.y - low.y))
        }
        var path = Path()
        path.addLines(points)
        path.closeSubpath()
        return path
    }

    private var todayPosition: AnnotationPosition {
        let corner = TodayLabel.corner(
            spent: chart.line, reference: chart.reference, projected: chart.projected ?? [],
            plan: chart.mode == "difference" ? nil : chart.planCents,
            bottom: chart.low, top: chart.high, first: from, last: last)
        return switch corner {
        case .topLeading: .topLeading
        case .topTrailing: .topTrailing
        case .bottomLeading: .bottomLeading
        case .bottomTrailing: .bottomTrailing
        }
    }

    @ViewBuilder private var sides: some View {
        if chart.mode == "difference" {
            VStack(alignment: .leading) {
                Text("More than \(chart.versus)")
                Spacer()
                Text("Less than \(chart.versus)").padding(.bottom, 20)
            }
            .font(.caption2)
            .foregroundStyle(.secondary)
            .allowsHitTesting(false)
        }
    }

    private func spoken(_ index: Int) -> (date: String, value: String)? {
        chart.points.first { $0.index == index }.map { point in
            (point.date, point.rows.map { "\($0.label) \($0.value)" }.joined(separator: ", "))
        }
    }

    @ChartContentBuilder private func marker(_ point: OverviewView.Chart.Point) -> some ChartContent {
        RuleMark(x: .value("Day", point.index))
            .foregroundStyle(Color.secondary.opacity(0.5))
            .annotation(position: .top, spacing: 0, overflowResolution: .init(x: .fit(to: .chart), y: .fit(to: .chart))) {
                VStack(alignment: .leading, spacing: 2) {
                    Text(point.date).font(.caption).foregroundStyle(.secondary)
                    ForEach(point.rows, id: \.label) { row in
                        HStack(spacing: 12) {
                            Text(row.label)
                            Spacer(minLength: 0)
                            Text(row.value).monospacedDigit().fontWeight(.semibold)
                        }
                        .font(.caption)
                    }
                }
                .fixedSize()
                .padding(8)
                .background(Color(.secondarySystemBackground), in: RoundedRectangle(cornerRadius: 10))
                .overlay(RoundedRectangle(cornerRadius: 10).strokeBorder(Color(.separator)))
            }
        if point.index < chart.line.count {
            PointMark(x: .value("Day", point.index), y: .value("Spent", chart.line[point.index]))
                .foregroundStyle(Color.brand)
                .symbolSize(70)
        }
    }
}

struct ChartLegend: View {
    let ends: [OverviewView.Chart.End]

    var body: some View {
        ViewThatFits(in: .horizontal) {
            HStack(alignment: .top, spacing: 20) { items }
            VStack(alignment: .leading, spacing: 8) { items }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
    }

    private var items: some View {
        ForEach(ends.filter { $0.on != .spent }, id: \.on) { end in
            VStack(alignment: .leading, spacing: 2) {
                HStack(spacing: 6) {
                    Line()
                        .stroke(color(end.on), style: StrokeStyle(lineWidth: 2, dash: dash(end.on)))
                        .frame(width: 16, height: 2)
                    Text(end.name).foregroundStyle(.secondary)
                }
                Text(end.value).monospacedDigit().fontWeight(.medium)
            }
            .font(.footnote)
            .fixedSize()
            .accessibilityElement(children: .combine)
        }
    }

    private func color(_ on: OverviewView.Chart.End.On) -> Color {
        switch on {
        case .reference: .secondary
        case .plan: .primary.opacity(0.55)
        case .projection, .spent: Color.brand
        }
    }

    private func dash(_ on: OverviewView.Chart.End.On) -> [CGFloat] {
        switch on {
        case .projection: [2, 3]
        case .plan: [6, 3]
        case .reference, .spent: []
        }
    }

    private struct Line: Shape {
        func path(in rect: CGRect) -> Path {
            Path { path in
                path.move(to: CGPoint(x: rect.minX, y: rect.midY))
                path.addLine(to: CGPoint(x: rect.maxX, y: rect.midY))
            }
        }
    }
}
