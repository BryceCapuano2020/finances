import FinancesKit
import SwiftUI

struct MoneyText: View {
    @Environment(AppStore.self) private var store
    let cents: Cents
    var style = MoneyStyle.cents
    var prefix = ""
    @State private var text = ""

    var body: some View {
        Text(prefix + text)
            .monospacedDigit()
            .task(id: cents) { text = (try? await store.logic.format(cents: cents, style: style)) ?? "" }
    }
}
