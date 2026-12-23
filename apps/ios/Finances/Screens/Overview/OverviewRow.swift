import FinancesKit
import SwiftUI

struct OverviewRow: View {
    let row: OverviewRowView

    var body: some View {
        NavigationLink(value: Destination.transaction(row.id)) {
            IconLine(icon: row.icon, title: row.title, tag: row.tag) {
                Text(row.amount.text)
                    .foregroundStyle(row.amount.tone.style)
            }
            .opacity(row.muted ? 0.65 : 1)
        }
    }
}

struct IconLine<Trailing: View>: View {
    let icon: String
    let title: String
    var tag: String?
    @ViewBuilder let trailing: Trailing

    var body: some View {
        HStack(spacing: 12) {
            IconBadge(icon: icon)
            VStack(alignment: .leading, spacing: 2) {
                Text(title).lineLimit(2)
                if let tag {
                    Text(tag).font(.caption).foregroundStyle(.secondary)
                }
            }
            .frame(maxWidth: .infinity, alignment: .leading)
            trailing
                .monospacedDigit()
                .fixedSize()
        }
        .frame(minHeight: 44)
        .accessibilityElement(children: .combine)
    }
}

struct IconBadge: View {
    let icon: String

    var body: some View {
        Image(systemName: IconSymbol.name(for: icon))
            .foregroundStyle(.tint)
            .frame(width: 32, height: 32)
            .background(.tint.opacity(0.12), in: Circle())
            .accessibilityHidden(true)
    }
}
