import FinancesKit
import SwiftUI

struct RuleRow: View {
    let row: RuleRowData
    let edit: () -> Void
    let open: () -> Void
    @Environment(\.dynamicTypeSize) private var typeSize

    var body: some View {
        HStack(spacing: 8) {
            Button(action: edit) {
                HStack(spacing: 10) {
                    Text(row.number)
                        .font(.footnote)
                        .monospacedDigit()
                        .foregroundStyle(.secondary)
                        .frame(minWidth: 18, alignment: .leading)
                    if !typeSize.isAccessibilitySize {
                        CategoryIcon(key: row.icon)
                    }
                    details
                    Spacer(minLength: 0)
                }
                .frame(minHeight: 44)
                .contentShape(Rectangle())
                .accessibilityElement(children: .combine)
            }
            .buttonStyle(.plain)
            Button(action: open) {
                count
                    .frame(minWidth: 44, minHeight: 44, alignment: .trailing)
                    .contentShape(Rectangle())
            }
            .buttonStyle(.borderless)
        }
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
        VStack(alignment: .trailing, spacing: 3) {
            if let status = row.status {
                Text(status)
                    .font(.footnote.weight(.medium))
                    .foregroundStyle(.orange)
            } else {
                Text(row.matches)
                    .monospacedDigit()
                    .foregroundStyle(row.matches == "0" ? Color.secondary : .accentColor)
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
