import FinancesKit
import SwiftUI

struct MonthTrend: View {
    let chart: ObjectChart
    var picked: String?
    let pick: (String) -> Void
    private let plot: CGFloat = 96

    var body: some View {
        VStack(alignment: .leading, spacing: 8) {
            FigureStrip {
                Figure(chart.average.label, text: chart.average.value)
                if let bar = chart.bars.first(where: { $0.key == picked }) {
                    Figure(bar.label, text: bar.value)
                }
            }
            HStack(alignment: .bottom, spacing: 4) {
                ForEach(chart.bars) { bar in
                    Button { pick(bar.key) } label: { column(bar) }
                        .buttonStyle(.plain)
                        .accessibilityLabel("\(bar.label) \(bar.value)")
                        .accessibilityAddTraits(bar.key == picked ? .isSelected : [])
                }
            }
            .overlay(alignment: .top) { line(at: chart.averageAt, color: .secondary) }
            .overlay(alignment: .top) {
                if let plan = chart.planAt { line(at: plan, color: .primary) }
            }
            .dynamicTypeSize(...DynamicTypeSize.xLarge)
        }
        .padding(.vertical, 4)
    }

    private func column(_ bar: ObjectChart.Bar) -> some View {
        let strong = bar.key == picked || (picked == nil && bar.selected)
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
