import FinancesKit
import Foundation

struct OverviewLaunch {
    var kind: PeriodKind?
    var steps = 0
    var day: String?
    var point: Int?
    var section: String?
    var over = false

    init() {}

    init(defaults: UserDefaults) {
        #if DEBUG
        kind = defaults.string(forKey: "period").flatMap(PeriodKind.init)
        steps = defaults.integer(forKey: "steps")
        day = defaults.string(forKey: "day")
        point = defaults.object(forKey: "point") == nil ? nil : defaults.integer(forKey: "point")
        section = defaults.string(forKey: "section")
        over = defaults.bool(forKey: "over")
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
