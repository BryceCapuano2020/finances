import FinancesKit
import SwiftUI

struct LinkAccountSection: View {
    let account: LinkReviewView.Account
    let pick: (String?) -> Void
    let toggle: (String) -> Void

    var body: some View {
        Section {
            VStack(alignment: .leading, spacing: 4) {
                Text(account.name).font(.headline)
                if let mask = account.mask {
                    Text("Ending \(mask)").font(.subheadline).foregroundStyle(.secondary)
                }
                ConnectionStatusLabel(status: account.tag)
            }
            .padding(.vertical, 4)
            Text("Matches").font(.subheadline).foregroundStyle(.secondary)
            ForEach(account.options, id: \.value) { option in
                Button { pick(option.value) } label: {
                    HStack {
                        Text(option.label)
                        Spacer(minLength: 0)
                        if option.selected {
                            Image(systemName: "checkmark").foregroundStyle(.tint)
                        }
                    }
                    .frame(minHeight: 32)
                    .contentShape(Rectangle())
                }
                .foregroundStyle(.primary)
                .accessibilityAddTraits(option.selected ? .isSelected : [])
            }
            ForEach(account.figures, id: \.label) { figure in
                LabeledContent(figure.label) { Text(figure.value).monospacedDigit() }
            }
            if let balance = account.balance {
                LabeledContent("Balance") { ConnectionStatusLabel(status: balance) }
            }
            if account.hasRows {
                DisclosureGroup("Rows") { rows }
            }
        }
    }

    @ViewBuilder
    private var rows: some View {
        if !account.likely.isEmpty {
            Text("Likely").font(.headline)
            ForEach(account.likely) { pair in
                Button { toggle(pair.id) } label: {
                    HStack(alignment: .top, spacing: 12) {
                        Image(systemName: pair.checked ? "checkmark.circle.fill" : "circle")
                            .foregroundStyle(pair.checked ? AnyShapeStyle(.tint) : AnyShapeStyle(.tertiary))
                        VStack(alignment: .leading, spacing: 6) {
                            Text(pair.date).font(.subheadline).foregroundStyle(.secondary)
                            side("Ingot", pair.ledger)
                            side("Bank", pair.bank)
                        }
                    }
                    .contentShape(Rectangle())
                }
                .foregroundStyle(.primary)
                .accessibilityAddTraits(pair.checked ? .isSelected : [])
            }
        }
        lines("Only in Ingot", account.onlyIngot)
        lines("Only at bank", account.onlyBank)
    }

    @ViewBuilder
    private func side(_ label: String, _ side: LinkReviewView.Side?) -> some View {
        if let side {
            VStack(alignment: .leading, spacing: 2) {
                Text(label).font(.caption).foregroundStyle(.secondary)
                HStack(alignment: .firstTextBaseline) {
                    Text(side.name).lineLimit(2)
                    Spacer(minLength: 8)
                    amount(side.amount)
                }
            }
        }
    }

    @ViewBuilder
    private func lines(_ title: String, _ lines: [LinkReviewView.Line]) -> some View {
        if !lines.isEmpty {
            Text(title).font(.headline)
            ForEach(lines) { line in
                HStack(alignment: .firstTextBaseline, spacing: 12) {
                    VStack(alignment: .leading, spacing: 2) {
                        Text(line.name).lineLimit(2)
                        Text(line.date).font(.subheadline).foregroundStyle(.secondary)
                    }
                    Spacer(minLength: 0)
                    amount(line.amount)
                }
            }
        }
    }

    private func amount(_ amount: Amount) -> some View {
        Text(amount.text)
            .monospacedDigit()
            .foregroundStyle(amount.tone.color)
            .fixedSize()
    }
}
