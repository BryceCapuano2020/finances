import FinancesKit
import SwiftUI

struct AccountAgeMark: View {
    let age: AccountAge

    var body: some View {
        HStack(spacing: 4) {
            if age.stale {
                Circle().fill(Color.orange).frame(width: 7, height: 7)
            }
            Text(age.figure).monospacedDigit().lineLimit(1)
        }
        .foregroundStyle(age.stale ? Color.orange : .secondary)
        .fixedSize()
        .accessibilityElement(children: .ignore)
        .accessibilityLabel(age.label)
    }
}
