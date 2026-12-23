import FinancesKit
import Foundation

struct TransactionsLaunch {
    let search: String?
    let group: String?
    let opens: String?
    let filters: Bool
    let atBottom: Bool
    let needsReview: Bool
    let undo: Bool
    let selects: Bool
    let sample: Bool

    init?(defaults: UserDefaults) {
        search = defaults.string(forKey: "txSearch")
        group = defaults.string(forKey: "txGroup")
        opens = defaults.string(forKey: "txOpen")
        filters = defaults.bool(forKey: "txFilters")
        atBottom = defaults.bool(forKey: "txBottom")
        needsReview = defaults.bool(forKey: "txNeedsReview")
        undo = defaults.bool(forKey: "txUndo")
        selects = defaults.bool(forKey: "txSelect")
        sample = defaults.bool(forKey: "sample")
    }

    static func row(_ wanted: String, in rows: [TransactionRowData]) -> TransactionRowData? {
        switch wanted {
        case "split": rows.first { $0.category.text == "Split" }
        case "payback": rows.first { $0.net != nil }
        default: rows.first
        }
    }
}
