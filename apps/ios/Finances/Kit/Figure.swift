import FinancesKit
import SwiftUI

struct Figure<Value: View>: View {
    let label: String
    @ViewBuilder let value: Value

    var body: some View {
        VStack(alignment: .leading, spacing: 2) {
            Text(label)
                .font(.subheadline)
                .foregroundStyle(.secondary)
            value
                .font(.headline)
                .monospacedDigit()
        }
        .padding(.vertical, 4)
        .accessibilityElement(children: .combine)
    }
}

extension Figure where Value == Text {
    init(_ label: String, text: String) {
        self.init(label: label) { Text(text) }
    }
}

extension ViewTone? {
    var style: Color {
        switch self {
        case .moneyIn: .green
        case .over: .red
        case .muted: .secondary
        case .caution: .orange
        case .accent: .accentColor
        case nil: .primary
        }
    }
}
