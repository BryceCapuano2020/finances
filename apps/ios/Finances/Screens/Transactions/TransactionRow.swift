import FinancesKit
import SwiftUI

struct TransactionRow: View {
    let row: TransactionRowData
    var showsDate = false
    var pageName: String?
    var pageCategory: String?
    var showsLogo = false
    @Environment(\.dynamicTypeSize) private var typeSize
    @ScaledMetric(relativeTo: .body) private var scale: CGFloat = 1

    var body: some View {
        HStack(alignment: .center, spacing: 12) {
            mark
                .overlay(alignment: .topLeading) {
                    if row.inReview {
                        Circle().fill(.tint).frame(width: 9, height: 9)
                            .accessibilityLabel("To review")
                    }
                }
            if typeSize.isAccessibilitySize {
                VStack(alignment: .leading, spacing: 4) {
                    details
                    amounts(.leading)
                }
                Spacer(minLength: 0)
            } else {
                details
                Spacer(minLength: 8)
                amounts(.trailing)
            }
        }
        .frame(minHeight: 44)
        .opacity(row.pending ? 0.75 : 1)
        .accessibilityElement(children: .combine)
    }

    @ViewBuilder private var mark: some View {
        if showsLogo, !row.venmo, let logo = row.logoUrl {
            AccountLogo(logo: logo, initials: row.initials, venmo: false, icon: row.icon, size: 36 * min(scale, 1.3))
        } else {
            CategoryIcon(key: row.icon)
        }
    }

    private var repeatsName: Bool { row.title == pageName }

    private var details: some View {
        VStack(alignment: .leading, spacing: 3) {
            Text(repeatsName ? row.date : row.title)
                .lineLimit(2)
            HStack(spacing: 8) {
                if showsDate && !repeatsName {
                    Text(row.date)
                } else if !repeatsName || row.category.text != pageCategory {
                    Text(row.category.text)
                        .foregroundStyle(row.category.tone == .caution ? Color.orange : .secondary)
                }
                if row.hit == nil, let memo = row.memo {
                    Text(memo).truncationMode(.tail)
                }
            }
            .font(.footnote)
            .foregroundStyle(.secondary)
            .lineLimit(1)
            if let hit = row.hit {
                reason(hit)
            }
            if !row.tags.isEmpty {
                FlowLayout(spacing: 4) {
                    ForEach(row.tags, id: \.self) { Mark(text: $0) }
                }
            }
        }
    }

    private func reason(_ hit: BankHit) -> some View {
        ViewThatFits(in: .horizontal) {
            marked(hit, after: hit.before).lineLimit(1)
            marked(hit, after: hit.before.isEmpty ? "" : "…").lineLimit(2)
        }
        .font(.footnote)
        .foregroundStyle(.secondary)
    }

    private func marked(_ hit: BankHit, after lead: String) -> Text {
        let match = Text(hit.match).bold().foregroundStyle(Color.brand)
        return Text("\(lead)\(match)\(hit.after)")
    }

    private func amounts(_ alignment: HorizontalAlignment) -> some View {
        VStack(alignment: alignment, spacing: 3) {
            SignedChip(amount: row.amount)
            if let net = row.net {
                HStack(spacing: 4) {
                    Text(net.label)
                    Text(net.value).monospacedDigit()
                }
                .font(.caption)
                .foregroundStyle(.secondary)
                .fixedSize()
            }
        }
    }
}

struct Mark: View {
    let text: String

    var body: some View {
        Text(text)
            .font(.caption2.weight(.medium))
            .foregroundStyle(.secondary)
            .lineLimit(1)
            .padding(.horizontal, 6)
            .padding(.vertical, 2)
            .background(Color(.tertiarySystemFill), in: Capsule())
    }
}

struct FlowLayout: Layout {
    var spacing: CGFloat = 8

    func sizeThatFits(proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) -> CGSize {
        arrange(subviews, within: proposal.width ?? .infinity).size
    }

    func placeSubviews(in bounds: CGRect, proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) {
        for (subview, frame) in zip(subviews, arrange(subviews, within: bounds.width).frames) {
            subview.place(
                at: CGPoint(x: bounds.minX + frame.minX, y: bounds.minY + frame.minY),
                proposal: ProposedViewSize(frame.size)
            )
        }
    }

    private func arrange(_ subviews: Subviews, within width: CGFloat) -> (size: CGSize, frames: [CGRect]) {
        var frames: [CGRect] = []
        var x: CGFloat = 0, y: CGFloat = 0, line: CGFloat = 0, widest: CGFloat = 0
        for subview in subviews {
            let ideal = subview.sizeThatFits(.unspecified)
            let size = CGSize(width: min(ideal.width, width), height: ideal.height)
            if x > 0, x + size.width > width {
                x = 0
                y += line + spacing
                line = 0
            }
            frames.append(CGRect(origin: CGPoint(x: x, y: y), size: size))
            x += size.width + spacing
            line = max(line, size.height)
            widest = max(widest, x - spacing)
        }
        return (CGSize(width: widest, height: y + line), frames)
    }
}
