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
                .font(.title2.weight(.semibold))
                .monospacedDigit()
        }
        .padding(.vertical, 4)
        .accessibilityElement(children: .combine)
    }
}

extension Figure where Value == MoneyText {
    init(_ label: String, cents: Cents, style: MoneyStyle = .dollars) {
        self.init(label: label) { MoneyText(cents: cents, style: style) }
    }
}

extension Figure where Value == Text {
    init(_ label: String, text: String) {
        self.init(label: label) { Text(text) }
    }
}
