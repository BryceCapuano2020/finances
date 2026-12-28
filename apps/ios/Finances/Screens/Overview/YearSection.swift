import FinancesKit
import SwiftUI

struct YearSection: View {
    let year: OverviewView.Year
    let pick: (String) -> Void

    var body: some View {
        Section {
            VStack(alignment: .leading, spacing: 12) {
                FigureStrip {
                    ForEach(year.figures, id: \.label) { Figure($0.label, text: $0.value) }
                }
                MonthBars(year: year, pick: pick)
            }
            .padding(.vertical, 4)
            if !year.changes.isEmpty {
                HStack {
                    Text("Category")
                    Spacer()
                    Text(year.changesAgainst)
                }
                .font(.footnote.weight(.semibold))
                .foregroundStyle(.secondary)
                ForEach(Array(year.changes.enumerated()), id: \.offset) { row($0.element) }
            }
        } header: {
            SectionTitle(year.title)
        }
        .id("year")
    }

    private func row(_ change: OverviewView.Year.Change) -> some View {
        HStack(spacing: 12) {
            VStack(alignment: .leading, spacing: 2) {
                Text(change.name).lineLimit(2)
                Text(change.value)
                    .font(.footnote)
                    .monospacedDigit()
                    .foregroundStyle(change.moneyIn ? Color.green : Color.secondary)
            }
            .frame(maxWidth: .infinity, alignment: .leading)
            Label(change.chip, systemImage: change.arrow == "down" ? "arrow.down" : "arrow.up")
                .font(.subheadline.weight(.medium))
                .monospacedDigit()
                .padding(.horizontal, 8)
                .padding(.vertical, 3)
                .background(Color.primary.opacity(0.08), in: Capsule())
                .fixedSize()
                .accessibilityLabel("\(change.said) \(change.chip)")
        }
        .frame(minHeight: 44)
    }
}
