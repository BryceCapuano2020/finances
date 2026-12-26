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
                    let open = opened.contains(holding.symbol)
                    Button {
                        withAnimation { opened.formSymmetricDifference([holding.symbol]) }
                    } label: {
                        HStack(spacing: 8) {
                            line(holding)
                            Image(systemName: open ? "chevron.down" : "chevron.right")
                                .font(.footnote.weight(.semibold))
                                .foregroundStyle(.tertiary)
                                .frame(width: 14)
                        }
                        .contentShape(Rectangle())
                    }
                    .foregroundStyle(.primary)
                    .accessibilityHint(open ? "Hides figures" : "Shows figures")
                    if open {
                        FigureStrip {
                            ForEach(holding.figures, id: \.label) { figure in
                                Figure(label: figure.label) { ArrowText(text: figure.value, arrow: figure.arrow) }
                            }
                        }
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
        Group {
            if typeSize >= .xxLarge {
                VStack(alignment: .leading, spacing: 4) {
                    HStack {
                        Text(holding.symbol)
                        Spacer(minLength: 8)
                        value(holding)
                    }
                    chip(holding)
                }
            } else {
                HStack(spacing: 8) {
                    Text(holding.symbol)
                    Spacer(minLength: 0)
                    chip(holding)
                    value(holding).frame(minWidth: 76, alignment: .trailing)
                }
            }
        }
        .frame(maxWidth: .infinity, minHeight: 32, alignment: .leading)
        .accessibilityElement(children: .combine)
    }

    private func value(_ holding: AccountPageView.Holding) -> some View {
        Text(holding.value).monospacedDigit()
    }

    @ViewBuilder private func chip(_ holding: AccountPageView.Holding) -> some View {
        if let chip = holding.chip {
            SignedChip(change: chip.value, arrow: chip.arrow)
                .accessibilityElement(children: .ignore)
                .accessibilityLabel([chip.label, chip.arrow, chip.value].compactMap(\.self).joined(separator: " "))
        }
    }
}
