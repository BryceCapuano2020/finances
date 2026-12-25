import FinancesKit
import SwiftUI

struct BreakdownSection: View {
    let breakdown: OverviewView.Breakdown
    let period: String
    let month: String?
    let openRow: (String) -> Void
    let showAll: () -> Void
    @State private var openFor: String?
    private var open: Bool { openFor == period }

    var body: some View {
        Section {
            ForEach(breakdown.rows, id: \.categoryId) { slice in
                if let id = slice.categoryId {
                    NavigationLink(value: Destination.category(id, month: month)) {
                        CategoryLine(icon: slice.icon, name: slice.name, amount: slice.amount, fill: slice.fill, tint: slice.tint)
                    }
                } else {
                    other(slice)
                }
            }
            Button("All categories", action: showAll)
                .frame(maxWidth: .infinity, minHeight: 44, alignment: .leading)
                .listRowInsets(.row)
        } header: {
            SectionTitle(title: "Breakdown") {
                Text(breakdown.total).monospacedDigit().foregroundStyle(.primary)
            }
        }
        .id("breakdown")
    }

    @ViewBuilder private func other(_ slice: OverviewView.Breakdown.Slice) -> some View {
        Button {
            withAnimation { openFor = open ? nil : period }
        } label: {
            HStack(spacing: 8) {
                CategoryLine(icon: slice.icon, name: slice.name, amount: slice.amount, fill: slice.fill, tint: slice.tint)
                Image(systemName: open ? "chevron.up" : "chevron.down")
                    .font(.footnote.weight(.semibold))
                    .foregroundStyle(.secondary)
            }
        }
        .foregroundStyle(.primary)
        .accessibilityValue(open ? "Expanded" : "Collapsed")
        if open {
            items(slice.rows)
            ForEach(slice.inside, id: \.categoryId) { inside in
                if let id = inside.categoryId, inside.rows.isEmpty {
                    NavigationLink(value: Destination.category(id, month: month)) { line(inside) }
                } else {
                    line(inside)
                    items(inside.rows)
                }
            }
        }
    }

    private func line(_ inside: OverviewView.Breakdown.Inside) -> some View {
        CategoryLine(icon: inside.icon, name: inside.name, amount: inside.amount, fill: inside.fill, tint: 30)
            .padding(.leading, 24)
    }

    private func items(_ rows: [OverviewView.Breakdown.Item]) -> some View {
        ForEach(rows, id: \.id) { row in
            Button { openRow(row.id) } label: {
                HStack {
                    Text(row.title).lineLimit(2)
                    Spacer()
                    Text(row.amount.text).monospacedDigit().foregroundStyle(row.amount.tone.color).fixedSize()
                }
                .padding(.leading, 44)
                .frame(minHeight: 44)
                .contentShape(Rectangle())
            }
            .buttonStyle(.plain)
        }
    }
}

private struct CategoryLine: View {
    let icon: String
    let name: String
    let amount: Amount
    let fill: Double
    let tint: Int

    var body: some View {
        HStack(spacing: 12) {
            CategoryIcon(key: icon, size: 32)
            VStack(alignment: .leading, spacing: 6) {
                HStack(alignment: .firstTextBaseline, spacing: 8) {
                    Text(name).lineLimit(2)
                    Spacer(minLength: 0)
                    Text(amount.text).monospacedDigit().foregroundStyle(amount.tone.color).fixedSize()
                }
                ShareBar(fraction: fill, color: .accentColor.opacity(Double(tint) / 100))
            }
        }
        .frame(minHeight: 44)
        .listRowInsets(.row)
        .accessibilityElement(children: .combine)
    }
}
