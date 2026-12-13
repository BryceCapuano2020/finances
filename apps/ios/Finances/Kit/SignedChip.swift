import FinancesKit
import SwiftUI

struct SignedChip: View {
    let cents: Cents
    var kind: CategoryKind?
    var overspend = false

    var body: some View {
        let rule = ChipRule(cents: cents, kind: kind, overspend: overspend)
        MoneyText(cents: abs(cents), prefix: rule.sign)
            .font(.subheadline.weight(.medium))
            .foregroundStyle(rule.tone.color)
            .padding(.horizontal, 8)
            .padding(.vertical, 3)
            .background(rule.tone.color.opacity(rule.tone == .neutral ? 0.08 : 0.12), in: Capsule())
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
