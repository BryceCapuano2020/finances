import FinancesKit
import Foundation

struct OverviewLaunch {
    var kind: PeriodKind?
    var steps = 0
    var day: String?
    var point: Int?
    var section: String?
    var over = false
    var tapsCategories = false
    var preferences: PreferencePatch?

    init() {}

    init(defaults: UserDefaults) {
        #if DEBUG
        kind = defaults.string(forKey: "period").flatMap(PeriodKind.init)
        steps = defaults.integer(forKey: "steps")
        day = defaults.string(forKey: "day")
        point = defaults.object(forKey: "point") == nil ? nil : defaults.integer(forKey: "point")
        section = defaults.string(forKey: "section")
        over = defaults.bool(forKey: "over")
        tapsCategories = defaults.string(forKey: "tap") == "categories"
        let chart = defaults.string(forKey: "chart")
        let compare = defaults.string(forKey: "compare")
        if chart != nil || compare != nil { preferences = PreferencePatch(spendingChart: chart, compareTo: compare) }
        #endif
    }
}

extension OverviewView.Headline {
    var stagedOver: OverviewView.Headline {
        var staged = self
        staged.flexible = .init(usedFraction: 1, monthFraction: flexible?.monthFraction, tone: .over, leftLabel: "$120 over", daysLabel: flexible?.daysLabel)
        return staged
    }
}
