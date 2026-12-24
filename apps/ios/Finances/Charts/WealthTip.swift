import SwiftUI

extension View {
    func wealthTip() -> some View {
        foregroundStyle(Color(.label))
            .background(Color(.secondarySystemGroupedBackground), in: RoundedRectangle(cornerRadius: 10))
            .overlay(RoundedRectangle(cornerRadius: 10).stroke(Color(.separator)))
    }
}
