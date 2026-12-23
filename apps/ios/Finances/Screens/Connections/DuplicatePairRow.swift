import FinancesKit
import SwiftUI

struct DuplicatePairRow: View {
    let line: DuplicatesView.Row
    let toggle: () -> Void

    var body: some View {
        Button(action: toggle) {
            HStack(alignment: .top, spacing: 12) {
                Image(systemName: line.checked ? "checkmark.circle.fill" : "circle")
                    .font(.title3)
                    .foregroundStyle(line.checked ? AnyShapeStyle(.tint) : AnyShapeStyle(.tertiary))
                    .accessibilityHidden(true)
                VStack(alignment: .leading, spacing: 6) {
                    side(line.keep)
                    if let removed = line.remove { side(removed) }
                    if line.byHand {
                        Text("Added by hand").font(.subheadline).foregroundStyle(.secondary)
                    }
                    if !line.carries.isEmpty {
                        Label {
                            VStack(alignment: .leading) {
                                ForEach(line.carries, id: \.self) { Text($0) }
                            }
                        } icon: {
                            Image(systemName: "arrow.turn.down.right")
                                .accessibilityLabel("Carries over")
                        }
                        .font(.subheadline)
                        .foregroundStyle(.secondary)
                    }
                }
                Spacer(minLength: 0)
                Text(line.amount.text)
                    .monospacedDigit()
                    .foregroundStyle(line.amount.tone.color)
                    .fixedSize()
            }
            .contentShape(Rectangle())
        }
        .foregroundStyle(.primary)
        .accessibilityAddTraits(line.checked ? .isSelected : [])
    }

    private func side(_ side: DuplicatesView.Side) -> some View {
        VStack(alignment: .leading, spacing: 2) {
            if let label = side.label {
                Text(label).font(.caption).foregroundStyle(.secondary)
            }
            Text(side.title).lineLimit(2)
            Text(side.date).font(.subheadline).foregroundStyle(.secondary)
        }
    }
}
