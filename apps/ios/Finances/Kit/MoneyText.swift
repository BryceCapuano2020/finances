import FinancesKit
import SwiftUI

struct MoneyText: View {
    @Environment(AppStore.self) private var store
    let cents: Cents
    var style = MoneyStyle.dollars
    @State private var text = ""

    var body: some View {
        Text(text)
            .monospacedDigit()
            .task(id: "\(cents) \(style)") { text = (try? await store.logic.format(cents: cents, style: style)) ?? "" }
    }
}
