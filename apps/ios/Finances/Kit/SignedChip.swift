import FinancesKit
import SwiftUI

struct SignedChip: View {
    let cents: Cents
    var kind: CategoryKind?
    var overspend = false

    var body: some View {
        let tone = ChipTone(cents: cents, kind: kind, overspend: overspend)
        MoneyText(cents: cents, style: tone.style)
            .font(.subheadline.weight(.medium))
            .foregroundStyle(tone.color)
            .padding(.horizontal, 8)
            .padding(.vertical, 3)
            .background(tone.color.opacity(tone == .neutral ? 0.08 : 0.12), in: Capsule())
    }
}

extension ChipTone {
    var color: Color {
        switch self {
        case .positive: .green
        case .neutral: .primary
        case .muted: .secondary
        case .negative: .red
        }
    }
}
