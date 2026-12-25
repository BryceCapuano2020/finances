import FinancesKit
import SwiftUI

struct MonthTrend: View {
    let chart: ObjectChart
    var picked: String?
    var namesLine = false
    let pick: (String) -> Void
    private let plot: CGFloat = 96

    var body: some View {
        VStack(alignment: .leading, spacing: 8) {
            if !namesLine, chart.average != nil || picked != nil {
                FigureStrip {
                    if let average = chart.average { Figure(average.label, text: average.value) }
                    if let bar = chart.bars.first(where: { $0.key == picked }) {
                        Figure(bar.label, text: bar.value)
                    }
                }
            }
            HStack(alignment: .top, spacing: 6) {
                HStack(alignment: .bottom, spacing: 4) {
                    ForEach(chart.bars) { bar in
                        Button { pick(bar.key) } label: { column(bar) }
                            .buttonStyle(.plain)
                            .accessibilityLabel("\(bar.label) \(bar.value)")
                            .accessibilityAddTraits(strong(bar) ? .isSelected : [])
                    }
                }
                .overlay(alignment: .top) {
                    if let average = chart.averageAt { line(at: average, color: .secondary) }
                }
                .overlay(alignment: .top) {
                    if let plan = chart.planAt { line(at: plan, color: .primary) }
                }
                if namesLine, let average = chart.average, let at = chart.averageAt { lineName(average, at: at) }
            }
            .dynamicTypeSize(...DynamicTypeSize.xLarge)
        }
        .padding(.vertical, 4)
    }

    private func strong(_ bar: ObjectChart.Bar) -> Bool {
        bar.key == picked || (picked == nil && bar.selected)
    }

    private func lineName(_ average: LabeledValue, at: Double) -> some View {
        let top = plot * (1 - at) - 13
        return VStack(alignment: .trailing, spacing: 0) {
            Text(average.label)
            Text(average.value).fontWeight(.semibold).monospacedDigit()
        }
        .font(.caption2)
        .foregroundStyle(.secondary)
        .fixedSize()
        .frame(height: 26)
        .offset(y: min(max(top, 0), plot - 26))
        .accessibilityElement(children: .combine)
    }

    private func column(_ bar: ObjectChart.Bar) -> some View {
        let strong = strong(bar)
        return VStack(spacing: 4) {
            ZStack(alignment: .bottom) {
                Color.clear
                if bar.outline > 0 {
                    RoundedRectangle(cornerRadius: 3)
                        .stroke(Color.accentColor, style: StrokeStyle(lineWidth: 1, dash: [3, 2]))
                        .frame(height: plot * bar.outline)
                }
                RoundedRectangle(cornerRadius: 3)
                    .fill(Color.accentColor.opacity(strong ? 1 : bar.over ? 0.6 : 0.35))
                    .frame(height: plot * max(0, bar.height))
            }
            .frame(height: plot)
            Text(bar.short)
                .font(.caption2)
                .fontWeight(strong ? .bold : .regular)
                .foregroundStyle(strong ? .primary : .secondary)
        }
        .contentShape(Rectangle())
    }

    private func line(at fraction: Double, color: Color) -> some View {
        GeometryReader { box in
            Path { path in
                path.move(to: CGPoint(x: 0, y: 0.5))
                path.addLine(to: CGPoint(x: box.size.width, y: 0.5))
            }
            .stroke(color, style: StrokeStyle(lineWidth: 1, dash: [4, 3]))
        }
        .frame(height: 1)
        .offset(y: plot * (1 - fraction))
        .allowsHitTesting(false)
        .accessibilityHidden(true)
    }
}
