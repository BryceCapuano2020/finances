import FinancesKit
import SwiftUI

struct RuleDetailScreen: View {
    @Environment(AppStore.self) private var store
    let id: String

    var body: some View {
        let rule = store.snapshot?.rules.first { $0.id == id }
        ScreenList {
            if let rule {
                Section {
                    Figure("Matches", text: RuleText.summary(rule))
                    Figure("Category", text: store.snapshot?.category(rule.actions.setCategoryId)?.name ?? "Unchanged")
                }
            } else {
                EmptyLine(text: "Rule not found")
            }
        }
        .navigationTitle("Rule")
        .navigationBarTitleDisplayMode(.inline)
    }
}
