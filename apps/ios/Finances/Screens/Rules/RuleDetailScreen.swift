import FinancesKit
import SwiftUI

struct RuleDetailScreen: View {
    let id: String
    @State private var view: RuleView?

    var body: some View {
        ScreenList {
            if let rule = view?.rule {
                Section {
                    Figure("Matches", text: rule.summary)
                    Figure("Category", text: rule.category)
                }
            } else if view != nil {
                EmptyLine(text: "Rule not found")
            }
        }
        .navigationTitle("Rule")
        .navigationBarTitleDisplayMode(.inline)
        .loading($view, from: "rule", with: IdParams(id))
    }
}
