import FinancesKit
import SwiftUI

struct MonthBars: View {
    let year: OverviewView.Year
    let pick: (String) -> Void
    private let plot: CGFloat = 96

    var body: some View {
        HStack(alignment: .bottom, spacing: 4) {
            ForEach(year.bars, id: \.key) { bar in
                Button { pick(bar.key) } label: { column(bar) }
                    .buttonStyle(.plain)
                    .disabled(bar.off)
                    .accessibilityLabel(bar.label)
                    .accessibilityAddTraits(bar.key == year.selected ? .isSelected : [])
            }
        }
        .overlay(alignment: .top) { if let at = year.avgAt { average(at) } }
        .dynamicTypeSize(...DynamicTypeSize.xLarge)
    }

    private func column(_ bar: OverviewView.Year.Bar) -> some View {
        VStack(spacing: 4) {
            ZStack(alignment: .bottom) {
                Color.clear
                if bar.key == year.current {
                    RoundedRectangle(cornerRadius: 3)
                        .stroke(Color.accentColor, style: StrokeStyle(lineWidth: 1, dash: [3, 2]))
                        .frame(height: plot * max(0, bar.outline))
                }
                RoundedRectangle(cornerRadius: 3)
                    .fill(Color.accentColor.opacity(bar.key == year.selected ? 1 : bar.over ? 0.6 : 0.35))
                    .frame(height: plot * max(0, bar.height))
            }
            .frame(height: plot)
            Text(bar.short)
                .font(.caption2)
                .fontWeight(bar.key == year.selected ? .bold : .regular)
                .foregroundStyle(bar.key == year.selected ? .primary : .secondary)
        }
        .contentShape(Rectangle())
    }

    private func average(_ at: Double) -> some View {
        Path { path in
            path.move(to: CGPoint(x: 0, y: 0.5))
            path.addLine(to: CGPoint(x: 2000, y: 0.5))
        }
        .stroke(Color.secondary, style: StrokeStyle(lineWidth: 1, dash: [4, 3]))
        .frame(height: 1)
        .clipped()
        .offset(y: plot * (1 - at))
        .allowsHitTesting(false)
        .accessibilityHidden(true)
    }
}
