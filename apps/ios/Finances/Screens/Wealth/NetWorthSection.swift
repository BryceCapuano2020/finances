import FinancesKit
import SwiftUI

struct NetWorthSection: View {
    @Environment(\.dynamicTypeSize) private var typeSize
    @State private var explaining = false
    let view: WealthView
    @Binding var range: String
    @Binding var point: Int?
    let failed: Bool

    var body: some View {
        Section {
            VStack(alignment: .leading, spacing: 12) {
                header
                if let chart = view.chart {
                    WealthNetWorthChart(chart: chart, selected: $point)
                } else if view.netWorth.empty {
                    EmptyLine(text: "No data")
                } else if failed {
                    ErrorLine(text: "History unavailable")
                } else {
                    ProgressView().frame(maxWidth: .infinity, minHeight: 220)
                }
                picker
            }
            .padding(.vertical, 4)
        }
    }

    private var dragged: (chart: WealthView.Chart, index: Int)? {
        guard typeSize < .xxLarge, let point, let chart = view.chart else { return nil }
        return (chart, min(max(point, 0), chart.days.count - 1))
    }

    private var header: some View {
        figure
            .frame(maxWidth: .infinity, alignment: .leading)
            .opacity(dragged == nil ? 1 : 0)
            .overlay(alignment: .topLeading) {
                if let dragged { NetWorthBreakdown(chart: dragged.chart, index: dragged.index) }
            }
    }

    private var figure: some View {
        HStack(alignment: .bottom, spacing: 0) {
            Figure(label: "Net worth") {
                FlowLayout(spacing: 8) {
                    Text(view.netWorth.value)
                    if let change = view.netWorth.change {
                        SignedChip(amount: change.amount)
                            .accessibilityLabel(change.label)
                    }
                }
            }
            if let leftOut = view.netWorth.leftOut {
                Button("Left out of the change", systemImage: "info.circle") { explaining = true }
                    .labelStyle(.iconOnly)
                    .buttonStyle(.borderless)
                    .foregroundStyle(.secondary)
                    .frame(width: 44, height: 36)
                    .contentShape(.rect)
                    .popover(isPresented: $explaining) {
                        Text(leftOut)
                            .font(.footnote)
                            .padding()
                            .presentationCompactAdaptation(.popover)
                    }
            }
        }
    }

    private var picker: some View {
        Picker("Range", selection: $range) {
            ForEach(view.ranges, id: \.value) { Text($0.value).tag($0.value) }
        }
        .pickerStyle(.segmented)
    }
}

struct WealthTableSheet: View {
    @Environment(\.dismiss) private var dismiss
    let title: String
    let table: WealthView.Table

    var body: some View {
        NavigationStack {
            List {
                ForEach(table.rows.indices, id: \.self) { index in
                    let row = table.rows[index]
                    Section(row.year.map { "\(row.date), \($0)" } ?? row.date) {
                        ForEach(Array(zip(table.columns, row.values)), id: \.0) { name, value in
                            LabeledContent(name) { Text(value).monospacedDigit() }
                        }
                    }
                }
            }
            .listSectionSpacing(.compact)
            .navigationTitle("Net worth")
            .navigationBarTitleDisplayMode(.inline)
            .accessibilityLabel(title)
            .toolbar {
                ToolbarItem(placement: .confirmationAction) { Button("Done") { dismiss() } }
            }
        }
        .presentationDragIndicator(.visible)
    }
}
