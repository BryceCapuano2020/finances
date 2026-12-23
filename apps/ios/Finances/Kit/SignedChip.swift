import FinancesKit
import SwiftUI

struct SignedChip: View {
    let amount: Amount
    var font = Font.subheadline.weight(.medium)

    var body: some View {
        Text(amount.text)
            .monospacedDigit()
            .font(font)
            .foregroundStyle(amount.tone.color)
            .lineLimit(1)
            .fixedSize()
            .padding(.horizontal, 8)
            .padding(.vertical, 3)
            .background(amount.tone.background, in: Capsule())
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
