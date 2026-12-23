import FinancesKit
import SwiftUI

struct RulesScreen: View {
    @Environment(AppStore.self) private var store

    var body: some View {
        let rules = store.snapshot?.rules ?? []
        ScreenList {
            Section {
                if rules.isEmpty { EmptyLine(text: "No rules") }
                ForEach(rules, id: \.id) { rule in
                    NavigationLink(value: Destination.rule(rule.id)) {
                        Text(RuleText.summary(rule))
                    }
                }
            }
        }
        .navigationTitle("Rules")
        .navigationBarTitleDisplayMode(.inline)
    }
}

enum RuleText {
    static func summary(_ rule: Rule) -> String {
        if let merchant = rule.criteria.merchant { return merchant.value }
        if let statement = rule.criteria.statementContains { return statement }
        return rule.id
    }
}
