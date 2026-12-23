import FinancesKit
import SwiftUI

struct SignedChip: View {
    let amount: Amount

    var body: some View {
        Text(amount.text)
            .monospacedDigit()
            .font(.subheadline.weight(.medium))
            .foregroundStyle(amount.tone.color)
            .padding(.horizontal, 8)
            .padding(.vertical, 3)
            .background(amount.tone.color.opacity(amount.tone == .neutral ? 0.08 : 0.12), in: Capsule())
    }
}

extension ChipTone {
    var color: Color {
        switch self {
        case .positive: .green
        case .neutral: .primary
        case .muted: .secondary
        }
    }
}
