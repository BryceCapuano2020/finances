import FinancesKit
import SwiftUI

struct GoalDetailScreen: View {
    @Environment(AppStore.self) private var store
    let id: String

    var body: some View {
        let goal = store.snapshot?.goals.first { $0.id == id }
        ScreenList {
            if let goal {
                Section {
                    Figure("Saved", cents: goal.currentCents)
                    Figure("Target", cents: goal.targetCents)
                    Figure("Monthly", cents: goal.monthlyPlannedCents)
                }
            } else {
                EmptyLine(text: "Goal not found")
            }
        }
        .navigationTitle(goal?.name ?? "")
        .navigationBarTitleDisplayMode(.inline)
    }
}
