import FinancesKit
import SwiftUI

extension View {
    func ungrouping(_ text: Binding<String>) -> some View {
        onChange(of: text.wrappedValue) { old, new in
            let typed = TypedAmount.ungrouped(new, after: old)
            if typed != new { text.wrappedValue = typed }
        }
    }
}
