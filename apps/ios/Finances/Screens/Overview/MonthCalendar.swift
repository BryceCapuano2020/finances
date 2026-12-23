import FinancesKit
import SwiftUI

struct MonthCalendar: View {
    let grid: OverviewView.Calendar.Grid
    let choose: (String) -> Void
    private let columns = Array(repeating: GridItem(.flexible(), spacing: 3), count: 7)

    var body: some View {
        LazyVGrid(columns: columns, spacing: 3) {
            ForEach(grid.weekdays, id: \.self) { day in
                Text(day)
                    .font(.caption2)
                    .foregroundStyle(.secondary)
                    .accessibilityHidden(true)
            }
            ForEach(0..<grid.leading, id: \.self) { _ in Color.clear }
            ForEach(grid.days, id: \.date) { day in
                Button { choose(day.date) } label: { DayCell(day: day) }
                    .buttonStyle(.plain)
                    .accessibilityLabel(day.label)
                    .accessibilityAddTraits(day.selected ? .isSelected : [])
            }
        }
        .dynamicTypeSize(...DynamicTypeSize.xxLarge)
        .listRowInsets(EdgeInsets(top: 10, leading: 8, bottom: 10, trailing: 8))
    }
}

private struct DayCell: View {
    @Environment(\.colorScheme) private var scheme
    let day: OverviewView.Calendar.Grid.Day

    private static let tints = [0, 0.2, 0.36, 0.56, 0.9]
    private var strong: Bool { day.shade == 4 }
    private var ink: Color { strong ? (scheme == .dark ? .black : .white) : .primary }

    var body: some View {
        VStack(spacing: 2) {
            HStack(spacing: 2) {
                Text("\(day.number)")
                    .font(.footnote)
                    .fontWeight(day.today ? .bold : .medium)
                    .fixedSize()
                marks
                Spacer(minLength: 0)
            }
            Spacer(minLength: 0)
            amount
        }
        .foregroundStyle(ink)
        .padding(3)
        .frame(maxWidth: .infinity, minHeight: 50)
        .background(background, in: RoundedRectangle(cornerRadius: 7))
        .overlay { ring }
        .contentShape(Rectangle())
    }

    private var marks: some View {
        HStack(spacing: 1) {
            ForEach(Array(day.billIcons.enumerated()), id: \.offset) { _, icon in mark(icon) }
            if day.transfers { mark("swap") }
        }
        .fontWeight(.semibold)
        .foregroundStyle(strong ? ink : .accentColor)
    }

    private func mark(_ icon: String) -> some View {
        Image(systemName: CategorySymbol.name(forKey: icon))
            .resizable()
            .scaledToFit()
            .frame(maxWidth: 11, maxHeight: 11)
    }

    @ViewBuilder private var amount: some View {
        if let text = day.amount {
            line(text.text).foregroundStyle(text.tone == .moneyIn ? .green : ink)
        } else if let due = day.due {
            line(due).foregroundStyle(.secondary)
        } else {
            line(" ")
        }
    }

    private func line(_ text: String) -> some View {
        Text(text)
            .font(.caption2.weight(day.amount == nil ? .medium : .semibold))
            .monospacedDigit()
            .lineLimit(1)
            .minimumScaleFactor(0.6)
    }

    private var background: Color {
        if day.future { return .clear }
        let tint = Self.tints[min(max(day.shade, 0), Self.tints.count - 1)]
        return tint == 0 ? Color.primary.opacity(0.04) : Color.accentColor.opacity(tint)
    }

    @ViewBuilder private var ring: some View {
        let shape = RoundedRectangle(cornerRadius: 7)
        if day.selected {
            shape.strokeBorder(Color.accentColor, lineWidth: 2.5)
        } else if day.today {
            shape.strokeBorder(Color.primary, lineWidth: 1.5)
        } else if day.future {
            shape.strokeBorder(Color.primary.opacity(0.12), lineWidth: 1)
        }
    }
}
