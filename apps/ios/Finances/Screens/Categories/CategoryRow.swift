import FinancesKit
import SwiftUI

struct CategoryRow: View {
    let row: CategoryListView.Row

    var body: some View {
        HStack(spacing: 12) {
            CategoryIcon(key: row.icon)
            VStack(alignment: .leading, spacing: 2) {
                Text(row.name)
                    .foregroundStyle(row.hidden ? .secondary : .primary)
                ViewThatFits(in: .horizontal) {
                    HStack(spacing: 10) { details }
                    VStack(alignment: .leading, spacing: 2) { details }
                }
                .font(.footnote)
                .foregroundStyle(.secondary)
            }
            Spacer(minLength: 8)
            Text(row.count)
                .monospacedDigit()
                .foregroundStyle(.secondary)
                .fixedSize()
                .accessibilityLabel(row.countLabel)
        }
        .frame(minHeight: 44)
        .contentShape(Rectangle())
        .accessibilityElement(children: .combine)
    }

    @ViewBuilder
    private var details: some View {
        ForEach(row.details, id: \.self) { Text($0).lineLimit(1) }
        if row.hidden { Label("Hidden", systemImage: "eye.slash").lineLimit(1) }
    }
}
