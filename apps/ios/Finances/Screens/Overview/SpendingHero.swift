import FinancesKit
import SwiftUI

struct SpendingHero: View {
    let view: OverviewView
    @Binding var point: Int?
    let choose: (PreferencePatch) -> Void

    private var hovered: OverviewView.Chart.Point? {
        point.flatMap { index in view.chart.points.first { $0.index == max(index, view.chart.first) } ?? view.chart.points.last }
    }

    var body: some View {
        VStack(alignment: .leading, spacing: 12) {
            HStack(alignment: .top) {
                FigureStrip {
                    flexible
                    if let bills = view.bills { billsBlock(bills) }
                }
                customize
            }
            PaceChart(chart: view.chart, selected: $point)
            ChartLegend(ends: view.chart.ends)
        }
        .padding(.vertical, 4)
    }

    private var flexible: some View {
        VStack(alignment: .leading, spacing: 6) {
            Figure(label: hovered?.headline.label ?? view.headline.label) {
                HStack(alignment: .firstTextBaseline, spacing: 6) {
                    Text(hovered?.headline.value ?? view.headline.value)
                        .foregroundStyle((hovered.map(\.headline.tone) ?? view.headline.tone).color)
                    if hovered == nil, let of = view.headline.of {
                        Text(of).font(.subheadline).foregroundStyle(.secondary)
                    }
                }
            }
            if let block = view.headline.flexible {
                ShareBar(fraction: block.usedFraction, tick: block.monthFraction, color: block.tone == .over ? .red : .accentColor)
                    .padding(.top, 3)
                    .padding(.bottom, 4)
                VStack(alignment: .leading, spacing: 0) {
                    if let left = block.leftLabel {
                        Text(left).foregroundStyle(block.tone == .over ? .red : .secondary)
                    }
                    if let days = block.daysLabel { Text(days).foregroundStyle(.secondary) }
                }
                .font(.footnote)
            }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
    }

    private func billsBlock(_ bills: OverviewView.Bills) -> some View {
        VStack(alignment: .leading, spacing: 2) {
            Figure(bills.label, text: bills.value)
            if let next = bills.next {
                Text(next)
                    .font(.footnote)
                    .foregroundStyle(.secondary)
                    .lineLimit(3)
            }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
    }

    private var customize: some View {
        Menu {
            Picker("Chart", selection: choice(view.customize.charts.first(where: \.selected)?.value) { .init(spendingChart: $0) }) {
                ForEach(view.customize.charts, id: \.value) { Text($0.label).tag($0.value) }
            }
            Picker("Compare to", selection: choice(view.customize.compare.first(where: \.selected)?.value) { .init(compareTo: $0) }) {
                ForEach(view.customize.compare, id: \.value) { option in
                    Text(option.label).tag(option.value).selectionDisabled(!option.available)
                }
            }
        } label: {
            Image(systemName: "slider.horizontal.3")
                .frame(width: 44, height: 44, alignment: .topTrailing)
                .contentShape(Rectangle())
        }
        .accessibilityLabel("Customize")
    }

    private func choice(_ shown: String?, patch: @escaping (String) -> PreferencePatch) -> Binding<String> {
        Binding(get: { shown ?? "" }, set: { choose(patch($0)) })
    }
}
