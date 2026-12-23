import FinancesKit
import SwiftUI

struct BudgetScreen: View {
    @Environment(PeriodState.self) private var periods
    @State private var view: BudgetView?

    private var month: PeriodParams? {
        periods.period.flatMap { $0.kind == .month ? PeriodParams($0) : nil }
    }

    var body: some View {
        ScreenList {
            Section { PeriodBar(kinds: [.month]) }
            if view?.sections.isEmpty == true { EmptyLine(text: "No categories") }
            ForEach(view?.sections ?? [], id: \.key) { section in
                Section(section.label) {
                    ForEach(section.rows) { row($0) }
                }
            }
        }
        .navigationTitle("Budget")
        .loading($view, from: "budget", with: month)
        .task(id: periods.period) {
            if let period = periods.period, period.kind != .month { try? await periods.choose(.month) }
        }
    }

    @ViewBuilder
    private func row(_ row: BudgetView.Section.Line) -> some View {
        let content = HStack(spacing: 12) {
            CategoryIcon(category: row.category)
            Text(row.name)
            Spacer()
            if let planned = row.planned {
                Text(planned)
                    .monospacedDigit()
                    .foregroundStyle(.secondary)
            }
        }
        if row.category == nil {
            content
        } else {
            NavigationLink(value: Destination.category(row.id)) { content }
        }
    }
}
