import FinancesKit
import SwiftUI

struct ActorIcon: View {
    let symbol: String
    @ScaledMetric(relativeTo: .body) private var scale: CGFloat = 1

    init(_ kind: ActivityActor.Kind) {
        symbol = switch kind {
        case .user: "person"
        case .rule: "line.3.horizontal.decrease"
        case .agent: "sparkles"
        case .sync: "arrow.triangle.2.circlepath"
        }
    }

    init(symbol: String) {
        self.symbol = symbol
    }

    var body: some View {
        Image(systemName: symbol)
            .font(.system(size: 14 * min(scale, 1.3)))
            .foregroundStyle(.tint)
            .frame(width: 32 * min(scale, 1.3), height: 32 * min(scale, 1.3))
            .background(.tint.opacity(0.12), in: Circle())
            .accessibilityHidden(true)
    }
}

struct ActivityTag: View {
    let text: String
    var struck = false
    var caution = false

    var body: some View {
        Text(text)
            .font(.footnote)
            .strikethrough(struck)
            .foregroundStyle(caution ? Color.orange : struck ? Color.secondary : Color.primary)
            .padding(.horizontal, 8)
            .padding(.vertical, 3)
            .background(
                caution ? Color.orange.opacity(0.14) : Color(.tertiarySystemFill),
                in: RoundedRectangle(cornerRadius: 8)
            )
    }
}

struct ActivityChange: View {
    let field: String?
    let before: String?
    let after: String?

    var body: some View {
        FlowLayout(spacing: 6) {
            if let field, !field.isEmpty {
                Text(field)
                    .font(.footnote)
                    .foregroundStyle(.secondary)
                    .padding(.vertical, 3)
            }
            if let before, !before.isEmpty {
                ActivityTag(text: before, struck: true)
            }
            if let after, !after.isEmpty {
                HStack(spacing: 6) {
                    if before?.isEmpty == false {
                        Image(systemName: "arrow.right")
                            .font(.caption2)
                            .foregroundStyle(.secondary)
                            .accessibilityLabel("to")
                    }
                    ActivityTag(text: after)
                }
            }
        }
    }
}

struct ActivityButton: View {
    let action: ActivityAction
    let busy: Bool
    let run: (ActivityAction) -> Void

    var body: some View {
        Button(action.label) { run(action) }
            .buttonStyle(.borderless)
            .font(.subheadline.weight(.semibold))
            .lineLimit(1)
            .fixedSize()
            .frame(minWidth: 44, minHeight: 44, alignment: .trailing)
            .contentShape(Rectangle())
            .disabled(busy)
            .accessibilityLabel(action.spoken)
    }
}
