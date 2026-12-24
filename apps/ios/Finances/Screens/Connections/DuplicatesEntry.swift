import FinancesKit
import SwiftUI

struct DuplicatesEntry: View {
    let entry: ConnectionsView.Duplicates
    let open: () -> Void

    var body: some View {
        Section("Duplicates") {
            Button(action: open) {
                HStack {
                    FigureStrip {
                        Figure(entry.count.label, text: entry.count.value)
                        if let total = entry.total {
                            Figure(total.label, text: total.value)
                        }
                    }
                    Image(systemName: "chevron.right")
                        .font(.footnote.weight(.semibold))
                        .foregroundStyle(.tertiary)
                }
                .contentShape(Rectangle())
            }
            .foregroundStyle(.primary)
            .accessibilityHint("Reviews duplicates")
        }
    }
}
