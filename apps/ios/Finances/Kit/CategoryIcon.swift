import FinancesKit
import SwiftUI

struct CategoryIcon: View {
    let category: FinancesKit.Category?

    var body: some View {
        Image(systemName: CategorySymbol.name(for: category))
            .font(.body)
            .foregroundStyle(.tint)
            .frame(width: 32, height: 32)
            .background(.tint.opacity(0.12), in: Circle())
            .accessibilityHidden(true)
    }
}
