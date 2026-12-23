import SwiftUI

struct IconLine<Trailing: View>: View {
    let icon: String
    let title: String
    var tag: String?
    var tagColor = Color.secondary
    @ViewBuilder let trailing: Trailing

    var body: some View {
        HStack(spacing: 12) {
            CategoryIcon(key: icon, size: 32)
            VStack(alignment: .leading, spacing: 2) {
                Text(title)
                    .lineLimit(3)
                    .multilineTextAlignment(.leading)
                if let tag {
                    Text(tag).font(.caption).foregroundStyle(tagColor)
                }
            }
            .frame(maxWidth: .infinity, alignment: .leading)
            trailing
                .monospacedDigit()
                .fixedSize()
        }
        .frame(minHeight: 44)
        .accessibilityElement(children: .combine)
    }
}
