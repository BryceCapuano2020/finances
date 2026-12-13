import FinancesKit
import SwiftUI

struct OverviewScreen: View {
    @Environment(AppStore.self) private var store
    @State private var figures: RoomFigures?

    var body: some View {
        ScreenList {
            Section { PeriodBar() }
            if let figures {
                Section {
                    Figure("Spent", cents: figures.spending.spentCents)
                    Figure("Flexible left", cents: figures.plan.flexLeftCents)
                    Figure("To review", text: String(figures.review.count))
                    Figure("Net worth", cents: figures.wealth.netWorthCents)
                }
            } else if store.snapshot == nil {
                EmptyLine(text: "No data yet")
            }
        }
        .task(id: store.snapshot?.transactions.count) {
            guard let snapshot = store.snapshot else { return }
            figures = try? await store.logic.rooms(snapshot: snapshot, today: store.today)
        }
    }
}
