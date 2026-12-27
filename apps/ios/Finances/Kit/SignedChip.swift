import FinancesKit
import SwiftUI

struct SignedChip: View {
    let amount: Amount
    var arrow: String?
    var font = Font.subheadline.weight(.medium)

    var body: some View {
        ArrowText(text: amount.text, arrow: arrow)
            .monospacedDigit()
            .font(font)
            .foregroundStyle(amount.tone.color)
            .lineLimit(1)
            .fixedSize()
            .padding(.horizontal, 8)
            .padding(.vertical, 3)
            .background(amount.text == "-" ? .clear : amount.tone.background, in: Capsule())
    }
}

extension Optional where Wrapped == ChipTone {
    var color: Color {
        switch self {
        case .moneyIn: .green
        case .over: .red
        case .caution: .orange
        case .accent: .accentColor
        case .muted: .secondary
        case nil: .primary
        }
    }

    var background: Color {
        self == nil || self == .muted ? Color(.tertiarySystemFill) : color.opacity(0.14)
    }
}

extension SignedChip {
    init(change text: String, arrow: String?) {
        let tone: ChipTone? = text == "-" ? .muted : arrow == "up" ? .moneyIn : nil
        self.init(amount: Amount(text: text, tone: tone), arrow: arrow)
    }
}

struct ArrowText: View {
    let text: String
    let arrow: String?

    var body: some View {
        if let arrow {
            HStack(spacing: 2) {
                Image(systemName: "arrow.\(arrow)")
                    .imageScale(.small)
                    .accessibilityLabel(arrow == "up" ? "Up" : "Down")
                Text(text)
            }
        } else {
            Text(text)
        }
    }
}
