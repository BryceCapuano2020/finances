import FinancesKit
import SwiftUI

struct RulesScreen: View {
    @State private var view: RulesView?

    var body: some View {
        ScreenList {
            Section {
                if view?.rows.isEmpty == true { EmptyLine(text: "No rules") }
                ForEach(view?.rows ?? []) { rule in
                    NavigationLink(value: Destination.rule(rule.id)) {
                        Text(rule.summary)
                    }
                }
            }
        }
        .navigationTitle("Rules")
        .navigationBarTitleDisplayMode(.inline)
        .loading($view, from: "rules")
    }
}
