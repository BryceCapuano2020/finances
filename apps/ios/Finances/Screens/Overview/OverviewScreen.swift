import FinancesKit
import SwiftUI

struct OverviewScreen: View {
    @Environment(AppStore.self) private var store
    @Environment(PeriodState.self) private var periods
    @State private var view: OverviewText?

    var body: some View {
        ScreenList {
            Section { PeriodBar() }
            if let view {
                Section {
                    Figure(label: "Flexible spending") {
                        HStack(alignment: .firstTextBaseline, spacing: 6) {
                            Text(view.spent)
                            if let of = view.flexible?.ofLabel {
                                Text(of).font(.body).foregroundStyle(.secondary)
                            }
                        }
                    }
                    if let flexible = view.flexible, let used = flexible.usedFraction {
                        VStack(spacing: 4) {
                            ProgressView(value: used).tint(flexible.over ? .red : nil)
                            HStack {
                                Text(flexible.leftLabel ?? "")
                                Spacer()
                                Text(flexible.daysLabel ?? "")
                            }
                            .font(.footnote)
                            .foregroundStyle(.secondary)
                        }
                    }
                }
                if let bills = view.bills {
                    Section {
                        Figure("Bills still to pay", text: bills.left)
                        if let next = bills.nextLabel {
                            Text(next).font(.footnote).foregroundStyle(.secondary)
                        }
                    }
                }
            } else if store.snapshot == nil {
                EmptyLine(text: "No data yet")
            }
        }
        .task(id: ScreenKey(store.snapshot, periods.period)) {
            guard let snapshot = store.snapshot, let period = periods.period else { view = nil; return }
            view = try? await store.logic.overview(snapshot, period: period, today: store.today)
        }
    }
}
