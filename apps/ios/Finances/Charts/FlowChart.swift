import FinancesKit
import SwiftUI

struct FlowChart: View {
    let chart: CashFlowView.Chart
    let tap: (CashFlowView.Node) -> Void
    private let slot = 50.0

    var body: some View {
        ZStack(alignment: .topLeading) {
            Canvas { context, _ in
                for link in chart.links {
                    context.fill(path(link), with: .color(link.color.shade.opacity(link.opacity)))
                }
                for node in chart.nodes { bar(node, in: &context) }
            }
            .accessibilityHidden(true)
            ForEach(chart.nodes) { node in label(node) }
        }
        .frame(width: chart.width, height: chart.height, alignment: .topLeading)
        .dynamicTypeSize(...DynamicTypeSize.large)
    }

    private func label(_ node: CashFlowView.Node) -> some View {
        let middle = node.height >= slot + 8 ? node.y + node.height / 2 : node.y + slot / 2
        return Button { tap(node) } label: {
            VStack(alignment: .leading, spacing: 0) {
                ForEach(Array(node.lines.enumerated()), id: \.offset) { Text($0.element) }
                if node.value != nil || node.change != nil {
                    HStack(spacing: 4) {
                        if let value = node.value { Text(value).fontWeight(.semibold) }
                        if let change = node.change {
                            Text(change).foregroundStyle(node.tone == "over" ? Color.orange : .green)
                        }
                    }
                }
            }
            .font(.system(size: 11))
            .monospacedDigit()
            .lineLimit(1)
            .minimumScaleFactor(0.8)
            .shadow(color: Color(.secondarySystemGroupedBackground), radius: 2)
            .shadow(color: Color(.secondarySystemGroupedBackground), radius: 2)
            .frame(width: node.labelWidth, alignment: .leading)
            .frame(height: slot)
            .padding(.leading, chart.nodeWidth + 5)
            .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .disabled(node.opens == nil)
        .offset(x: node.x, y: middle - slot / 2)
        .accessibilityLabel(node.spoken)
        .accessibilityValue(node.opens == "group" ? (node.open ? "Expanded" : "Collapsed") : "")
    }

    private func path(_ link: CashFlowView.Link) -> Path {
        let middle = (link.x0 + link.x1) / 2
        return Path { path in
            path.move(to: CGPoint(x: link.x0, y: link.y0))
            path.addCurve(
                to: CGPoint(x: link.x1, y: link.y1),
                control1: CGPoint(x: middle, y: link.y0), control2: CGPoint(x: middle, y: link.y1)
            )
            path.addLine(to: CGPoint(x: link.x1, y: link.y1 + link.width))
            path.addCurve(
                to: CGPoint(x: link.x0, y: link.y0 + link.width),
                control1: CGPoint(x: middle, y: link.y1 + link.width),
                control2: CGPoint(x: middle, y: link.y0 + link.width)
            )
            path.closeSubpath()
        }
    }

    private func bar(_ node: CashFlowView.Node, in context: inout GraphicsContext) {
        let rect = CGRect(x: node.x, y: node.y, width: chart.nodeWidth, height: node.height)
        let shape = Path(roundedRect: rect, cornerRadius: 3)
        let color = node.color.shade.opacity(node.faded ? 0.65 : 1)
        context.fill(shape, with: .color(color))
        guard node.hatch > 0 else { return }
        let top = rect.maxY - rect.height * node.hatch
        var clipped = context
        clipped.clip(to: Path(CGRect(x: rect.minX, y: top, width: rect.width, height: rect.maxY - top)))
        clipped.fill(shape, with: .color(Color(.secondarySystemGroupedBackground)))
        var stripes = Path()
        for y in stride(from: top - rect.width, through: rect.maxY, by: 6) {
            stripes.move(to: CGPoint(x: rect.minX, y: y))
            stripes.addLine(to: CGPoint(x: rect.maxX, y: y + rect.width))
        }
        clipped.stroke(stripes, with: .color(color), lineWidth: 3)
    }
}

extension FlowColor {
    var shade: Color {
        switch self {
        case .in: .green
        case .muted: .secondary
        case .primary: .primary
        case .accent: .accentColor
        }
    }
}
