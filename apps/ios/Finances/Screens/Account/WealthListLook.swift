import SwiftUI

extension View {
    @ViewBuilder func wealthListLook() -> some View {
        let list = listSectionSpacing(16).contentMargins(.top, 0, for: .scrollContent)
        if #available(iOS 26.0, *) {
            list.scrollEdgeEffectStyle(.hard, for: .top)
        } else {
            list
        }
    }
}
