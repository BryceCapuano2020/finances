import FinancesKit
import SwiftUI

struct RecentSection: View {
    @Environment(Navigator.self) private var navigator
    let days: [OverviewView.DayRows]

    var body: some View {
        Section {
            if days.isEmpty { EmptyLine(text: "No transactions") }
            ForEach(days, id: \.date) { day in
                Text(day.title)
                    .font(.footnote.weight(.semibold))
                    .foregroundStyle(.secondary)
                    .accessibilityAddTraits(.isHeader)
                ForEach(day.rows) { OverviewRow(row: $0) }
            }
        } header: {
            SectionTitle(title: "Recent") {
                Button("All transactions") { navigator.spendingPage = .transactions }
                    .frame(minHeight: 44)
            }
        }
        .id("recent")
    }
}

struct DaySection: View {
    let day: OverviewView.Calendar.DayList
    var close: (() -> Void)?
    @State private var showsTransfers = false

    var body: some View {
        Section {
            if let empty = day.empty { EmptyLine(text: empty) }
            ForEach(day.rows) { OverviewRow(row: $0) }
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
        Text(other.label)
            .font(.footnote.weight(.semibold))
            .foregroundStyle(.secondary)
            .accessibilityAddTraits(.isHeader)
        ForEach(other.rows) { OverviewRow(row: $0) }
        ForEach(other.bills, id: \.billId) { bill in
            IconLine(icon: bill.icon, title: bill.name, tag: bill.tag) { Text(bill.amount) }
        }
        if let transfers = other.transfers {
            DisclosureGroup(isExpanded: $showsTransfers) {
                ForEach(transfers.rows) { OverviewRow(row: $0) }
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
