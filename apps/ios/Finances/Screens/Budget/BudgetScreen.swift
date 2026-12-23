import FinancesKit
import SwiftUI

struct BudgetScreen: View {
    @Environment(AppStore.self) private var store
    @Environment(PeriodState.self) private var periods
    @State private var sections: [BudgetSection] = []

    var body: some View {
        ScreenList {
            Section { PeriodBar(kinds: [.month]) }
            if sections.isEmpty { EmptyLine(text: "No categories") }
            ForEach(sections, id: \.key) { section in
                Section(section.label) {
                    ForEach(section.rows, id: \.id) { row($0) }
                }
            }
        }
        .navigationTitle("Budget")
        .task(id: ScreenKey(store.snapshot, periods.period)) {
            guard let snapshot = store.snapshot, let period = periods.period else { sections = []; return }
            guard period.kind == .month else { try? await periods.choose(.month); return }
            sections = (try? await store.logic.budgetSections(snapshot, period: period, today: store.today)) ?? []
        }
    }

    @ViewBuilder
    private func row(_ row: BudgetSection.Row) -> some View {
        let content = HStack(spacing: 12) {
            CategoryIcon(category: store.snapshot?.category(row.id))
            Text(row.name)
            Spacer()
            if store.snapshot?.category(row.id) != nil || row.planCents != 0 {
                MoneyText(cents: row.planCents)
                    .foregroundStyle(.secondary)
            }
        }
        if store.snapshot?.category(row.id) == nil {
            content
        } else {
            NavigationLink(value: Destination.category(row.id)) { content }
        }
    }
}
