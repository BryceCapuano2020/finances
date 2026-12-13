import SwiftUI

struct PlanScreen: View {
    @Environment(Navigator.self) private var navigator

    var body: some View {
        @Bindable var navigator = navigator
        Group {
            switch navigator.planPage {
            case .budget: BudgetScreen()
            case .goals: GoalsScreen()
            }
        }
        .navigationTitle("Plan")
        .toolbar {
            ToolbarItem(placement: .principal) {
                Picker("Page", selection: $navigator.planPage) {
                    Text("Budget").tag(PlanPage.budget)
                    Text("Goals").tag(PlanPage.goals)
                }
                .pickerStyle(.segmented)
            }
        }
        .navigationBarTitleDisplayMode(.inline)
    }
}
