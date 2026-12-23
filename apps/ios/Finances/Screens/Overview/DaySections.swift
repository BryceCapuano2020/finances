import FinancesKit
import SwiftUI

struct RecentSection: View {
    let days: [OverviewView.DayRows]
    let open: (String) -> Void
    let showAll: () -> Void

    var body: some View {
        Section {
            if days.isEmpty { EmptyLine(text: "No transactions") }
            ForEach(days, id: \.date) { day in
                DayHeading(text: day.title)
                ForEach(day.rows) { RowButton(row: $0, open: open) }
            }
        } header: {
            SectionTitle(title: "Recent") {
                Button("All transactions", action: showAll)
                    .frame(minHeight: 44)
            }
        }
        .id("recent")
    }
}

struct DaySection: View {
    let day: OverviewView.Calendar.DayList
    var close: (() -> Void)?
    let open: (String) -> Void
    @State private var showsTransfers = false

    var body: some View {
        Section {
            if let empty = day.empty { EmptyLine(text: empty) }
            ForEach(day.rows) { RowButton(row: $0, open: open) }
            if let other = day.notSpending { notSpending(other) }
        } header: {
            SectionTitle(title: day.title) {
                HStack(spacing: 12) {
                    if let total = day.total {
                        Text(total).monospacedDigit().foregroundStyle(.primary)
                    }
                    if let close {
                        Button("Recent", action: close).frame(minHeight: 44)
                    }
                }
            }
        }
    }

    @ViewBuilder private func notSpending(_ other: OverviewView.Calendar.DayList.NotSpending) -> some View {
        DayHeading(text: other.label)
        ForEach(other.rows) { RowButton(row: $0, open: open) }
        ForEach(other.bills, id: \.billId) { bill in
            HStack(spacing: 12) {
                CategoryIcon(key: bill.icon)
                Text(bill.name).lineLimit(2)
                Mark(text: bill.tag)
                Spacer(minLength: 8)
                Text(bill.amount).monospacedDigit().fixedSize()
            }
            .frame(minHeight: 44)
            .listRowInsets(.row)
            .accessibilityElement(children: .combine)
        }
        if let transfers = other.transfers {
            DisclosureGroup(isExpanded: $showsTransfers) {
                ForEach(transfers.rows) { RowButton(row: $0, open: open) }
            } label: {
                HStack(spacing: 12) {
                    Text(transfers.label)
                    Spacer()
                    Text("\(transfers.count)").foregroundStyle(.secondary)
                    Text(transfers.total).monospacedDigit().foregroundStyle(.secondary)
                }
                .frame(minHeight: 44)
            }
        }
    }
}

private struct DayHeading: View {
    let text: String

    var body: some View {
        Text(text)
            .font(.footnote.weight(.semibold))
            .foregroundStyle(.secondary)
            .accessibilityAddTraits(.isHeader)
            .listRowSeparator(.hidden, edges: .bottom)
            .listRowInsets(EdgeInsets(top: 12, leading: 16, bottom: 0, trailing: 16))
    }
}

private struct RowButton: View {
    let row: TransactionRowData
    let open: (String) -> Void

    var body: some View {
        Button { open(row.id) } label: {
            TransactionRow(row: row)
                .foregroundStyle(.primary)
                .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .listRowInsets(.row)
    }
}

extension EdgeInsets {
    static let row = EdgeInsets(top: 8, leading: 16, bottom: 8, trailing: 16)
}
