import FinancesKit
import SwiftUI

struct CategoryIcon: View {
    let symbol: String
    var size: CGFloat
    @ScaledMetric(relativeTo: .body) private var scale: CGFloat = 1

    init(category: CategoryRef?) {
        self.init(symbol: CategorySymbol.name(for: category))
    }

    init(key: String?, size: CGFloat = 36) {
        self.init(symbol: CategorySymbol.name(forKey: key), size: size)
    }

    private init(symbol: String, size: CGFloat = 32) {
        self.symbol = symbol
        self.size = size
    }

    var body: some View {
        Image(systemName: symbol)
            .font(.system(size: size * 0.45 * min(scale, 1.3)))
            .foregroundStyle(.tint)
            .frame(width: size * min(scale, 1.3), height: size * min(scale, 1.3))
            .background(.tint.opacity(0.12), in: Circle())
            .accessibilityHidden(true)
    }
}
