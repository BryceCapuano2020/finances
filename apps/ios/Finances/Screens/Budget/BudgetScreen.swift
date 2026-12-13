import FinancesKit
import SwiftUI

struct BudgetScreen: View {
    @Environment(AppStore.self) private var store
    @Environment(PeriodState.self) private var periods

    var body: some View {
        let categories = store.snapshot?.categories.filter { $0.kind == .expense && !$0.disabled } ?? []
        ScreenList {
            Section { PeriodBar(kinds: [.month]) }
            Section {
                if categories.isEmpty { EmptyLine(text: "No categories") }
                ForEach(categories, id: \.id) { category in
                    NavigationLink(value: Destination.category(category.id)) {
                        HStack(spacing: 12) {
                            CategoryIcon(category: category)
                            Text(category.name)
                            Spacer()
                            MoneyText(cents: planned(category), style: .dollars)
                                .foregroundStyle(.secondary)
                        }
                    }
                }
            }
        }
    }

    private func planned(_ category: FinancesKit.Category) -> Cents {
        let month = String(periods.period?.start.prefix(7) ?? "")
        return store.snapshot?.budget.first { $0.month == month && $0.categoryId == category.id }?.plannedCents ?? 0
    }
}
