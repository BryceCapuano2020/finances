import FinancesKit
import SwiftUI

struct RuleRow: View {
    let row: RuleRowData
    @Environment(\.dynamicTypeSize) private var typeSize

    var body: some View {
        HStack(spacing: 10) {
            Text(row.number)
                .font(.footnote)
                .monospacedDigit()
                .foregroundStyle(.secondary)
                .frame(minWidth: 18, alignment: .leading)
            if !typeSize.isAccessibilitySize {
                CategoryIcon(key: row.icon)
            }
            if typeSize.isAccessibilitySize {
                VStack(alignment: .leading, spacing: 4) {
                    details
                    count
                }
                Spacer(minLength: 0)
            } else {
                details
                Spacer(minLength: 8)
                count
            }
        }
        .frame(minHeight: 44)
        .accessibilityElement(children: .combine)
    }

    private var details: some View {
        VStack(alignment: .leading, spacing: 3) {
            Text(row.title)
                .lineLimit(2)
            ForEach(row.conditions, id: \.self) { condition in
                Text(condition)
                    .font(.footnote)
                    .foregroundStyle(.secondary)
                    .lineLimit(2)
            }
            FlowLayout(spacing: 6) {
                if let category = row.category {
                    Text(category)
                        .font(.footnote.weight(.medium))
                }
                ForEach(row.notes, id: \.self) { Mark(text: $0) }
            }
        }
    }

    @ViewBuilder
    private var count: some View {
        VStack(alignment: typeSize.isAccessibilitySize ? .leading : .trailing, spacing: 3) {
            if let status = row.status {
                Text(status)
                    .font(.footnote.weight(.medium))
                    .foregroundStyle(.orange)
            } else {
                Text(row.matches)
                    .monospacedDigit()
                    .foregroundStyle(row.matches == "0" ? Color.secondary : .primary)
                    .accessibilityLabel("Matches \(row.matches)")
            }
            if row.unused {
                Image(systemName: "circle.slash")
                    .font(.footnote)
                    .foregroundStyle(.secondary)
                    .accessibilityLabel("Matches nothing")
            }
        }
        .fixedSize()
    }
}
