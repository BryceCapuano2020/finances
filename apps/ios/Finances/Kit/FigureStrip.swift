import SwiftUI

struct FigureStrip<Content: View>: View {
    @Environment(\.dynamicTypeSize) private var typeSize
    @ViewBuilder let content: Content

    var body: some View {
        let layout = typeSize >= .xxLarge
            ? AnyLayout(VStackLayout(alignment: .leading, spacing: 8))
            : AnyLayout(HStackLayout(alignment: .top, spacing: 24))
        layout { content }
            .frame(maxWidth: .infinity, alignment: .leading)
    }
}

struct ShareBar: View {
    let fraction: Double
    var tick: Double?
    var color = Color.accentColor

    var body: some View {
        GeometryReader { box in
            ZStack(alignment: .leading) {
                Capsule().fill(Color.primary.opacity(0.08))
                Capsule().fill(color).frame(width: box.size.width * min(max(fraction, 0), 1))
                if let tick {
                    Rectangle()
                        .fill(Color.primary)
                        .frame(width: 2, height: 12)
                        .offset(x: box.size.width * min(max(tick, 0), 1) - 1)
                }
            }
        }
        .frame(height: 6)
        .accessibilityHidden(true)
    }
}
