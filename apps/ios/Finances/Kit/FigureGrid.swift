import SwiftUI

struct FigureGrid<Content: View>: View {
    @Environment(\.dynamicTypeSize) private var typeSize
    let columns: Int
    @ViewBuilder let content: Content

    var body: some View {
        let column = GridItem(.flexible(), alignment: .topLeading)
        LazyVGrid(
            columns: Array(repeating: column, count: typeSize >= .xxLarge ? 1 : columns),
            alignment: .leading,
            spacing: 8
        ) { content }
    }
}
