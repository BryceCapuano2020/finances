import FinancesKit
import SwiftUI

struct NetWorthSection: View {
    @Environment(AppStore.self) private var store
    let view: WealthView
    @Binding var range: String
    @Binding var point: Int?
    let failed: Bool
    let showTable: () -> Void

    var body: some View {
        Section {
            VStack(alignment: .leading, spacing: 12) {
                figure
                picker
                if let chart = view.chart {
                    WealthNetWorthChart(chart: chart, selected: $point)
                } else if view.netWorth.empty {
                    EmptyLine(text: "No data yet")
                } else if failed {
                    ErrorLine(text: "History unavailable")
                } else {
                    ProgressView().frame(maxWidth: .infinity, minHeight: 220)
                }
            }
            .padding(.vertical, 4)
            if let backfill = view.backfill {
                Toggle("Include accounts before they connected", isOn: Binding(
                    get: { backfill.on },
                    set: { on in Task { try? await store.includeBeforeConnected(on) } }
                ))
                .font(.subheadline)
            }
            if view.table != nil {
                Button("Table", systemImage: "tablecells", action: showTable)
                    .foregroundStyle(.primary)
            }
            if let stale = view.stale {
                DisclosureGroup {
                    Text(stale.names).font(.footnote).foregroundStyle(.secondary)
                } label: {
                    Text(stale.label).font(.subheadline).foregroundStyle(.orange)
                }
            }
        }
    }

    private var figure: some View {
        VStack(alignment: .leading, spacing: 2) {
            Figure(label: "Net worth") {
                FlowLayout(spacing: 8) {
                    Text(view.netWorth.value)
                    if let change = view.netWorth.change {
                        SignedChip(amount: change.amount)
                            .accessibilityLabel(change.label)
                    }
                    if let since = view.netWorth.since {
                        Text(since).font(.footnote).foregroundStyle(.secondary).accessibilityHidden(true)
                    }
                }
            }
            if let leftOut = view.netWorth.leftOut {
                Text(leftOut).font(.footnote).foregroundStyle(.secondary)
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
