import FinancesKit
import SwiftUI

struct GoalsScreen: View {
    @Environment(AppStore.self) private var store

    var body: some View {
        let goals = store.snapshot?.goals ?? []
        ScreenList {
            Section {
                if goals.isEmpty { EmptyLine(text: "No goals") }
                ForEach(goals, id: \.id) { goal in
                    NavigationLink(value: Destination.goal(goal.id)) {
                        HStack {
                            Text(goal.name)
                            Spacer()
                            MoneyText(cents: goal.currentCents, style: .dollars)
                                .foregroundStyle(.secondary)
                        }
                    }
                }
            }
        }
    }
}
