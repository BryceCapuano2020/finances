import FinancesKit
import SwiftUI

struct BudgetLaunch {
    enum Action {
        case edit(BudgetCell)
        case open(Destination)
        case suggest
    }

    let section: String?
    let show: String?
    let compare: String?
    let off: String?
    let month: Int

    init?(defaults: UserDefaults) {
        #if DEBUG
        section = defaults.string(forKey: "budgetSection")
        show = defaults.string(forKey: "budgetShow")
        compare = defaults.string(forKey: "budgetCompare")
        off = defaults.string(forKey: "budgetOff")
        month = defaults.integer(forKey: "budgetMonth")
        #else
        return nil
        #endif
    }

    @MainActor
    func run(
        _ view: BudgetView, store: AppStore, scroll: ScrollViewProxy, params: BudgetParams?,
        perform: (Action) -> Void
    ) async {
        if let compare { try? await store.compareBudget(compare) }
        if let off { try? await store.toggleBudgetLine(off) }
        if show == "over", let row = view.flexible?.rows.first, let params {
            try? await store.setPlan("row:\(row.id)", to: "20", in: params)
        }
        if show == "latecard" { await ScheduleLaunch.addLate(to: store) }
        try? await Task.sleep(for: .milliseconds(600))
        if let section { scroll.scrollTo(section, anchor: .top) }
        let fresh: BudgetView? = if let params { await store.view("budget", params) } else { nil }
        let shown = fresh ?? view
        let cells = (shown.flexible?.rows.compactMap(\.cell) ?? []) + (shown.bills?.rows.compactMap(\.cell) ?? [])
        switch show {
        case "edit": if let cell = cells.first(where: \.editable) { perform(.edit(cell)) }
        case "fund": if let fund = shown.funds.rows.first { perform(.edit(fund.target)) }
        case "schedule", "add", "late": perform(.open(.schedule))
        case "bill":
            if let bill = shown.bills?.rows.first(where: { $0.opens == "bill" }) {
                perform(.open(.bill(id: bill.opensId, month: bill.month)))
            }
        case "suggest": perform(.suggest)
        default: break
        }
    }
}
