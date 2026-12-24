import FinancesKit
import SwiftUI

struct RuleMatches: View {
    let matches: RuleEditorView.Matches
    @Binding var showsAll: Bool

    var body: some View {
        Section {
            Figure("Matches", text: matches.count)
            ForEach(matches.rows) { row in
                NavigationLink(value: Destination.transaction(row.id)) {
                    HStack(spacing: 8) {
                        VStack(alignment: .leading, spacing: 3) {
                            Text(row.title).lineLimit(2)
                            Text(row.detail)
                                .font(.footnote)
                                .foregroundStyle(.secondary)
                                .lineLimit(2)
                        }
                        Spacer(minLength: 8)
                        SignedChip(amount: row.amount)
                    }
                    .frame(minHeight: 44)
                }
            }
            if let more = matches.more {
                Button(more) { showsAll.toggle() }
                    .frame(minHeight: 44)
            }
        }
    }
}
