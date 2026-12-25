import FinancesKit
import SwiftUI

struct HoldingsSection: View {
    @Environment(\.dynamicTypeSize) private var typeSize
    let holdings: [AccountPageView.Holding]
    let note: String?
    @Binding var opened: Set<String>

    var body: some View {
        if !holdings.isEmpty || note != nil {
            Section {
                ForEach(holdings, id: \.symbol) { holding in
                    DisclosureGroup(isExpanded: isOpen(holding.symbol)) {
                        FigureStrip {
                            ForEach(holding.figures, id: \.label) { Figure($0.label, text: $0.value) }
                        }
                    } label: {
                        line(holding)
                    }
                }
            } header: {
                SectionTitle(title: "Holdings") {
                    if let note { Text(note).foregroundStyle(.secondary) }
                }
            }
            .id("holdings")
        }
    }

    private func line(_ holding: AccountPageView.Holding) -> some View {
        let wide = typeSize >= .xxLarge
        let layout = wide
            ? AnyLayout(VStackLayout(alignment: .leading, spacing: 4))
            : AnyLayout(HStackLayout(spacing: 8))
        return layout {
            Text(holding.symbol)
            if !wide { Spacer(minLength: 0) }
            if let chip = holding.chip {
                SignedChip(change: chip.value, arrow: chip.arrow)
                    .accessibilityLabel("\(chip.label) \(chip.arrow ?? "") \(chip.value)")
            }
            Text(holding.value)
                .monospacedDigit()
                .frame(minWidth: wide ? nil : 76, alignment: .trailing)
        }
        .frame(maxWidth: .infinity, minHeight: 32, alignment: .leading)
        .accessibilityElement(children: .combine)
    }

    private func isOpen(_ symbol: String) -> Binding<Bool> {
        Binding(
            get: { opened.contains(symbol) },
            set: { if $0 { opened.insert(symbol) } else { opened.remove(symbol) } }
        )
    }
}
