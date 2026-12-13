enum AppTab: String, CaseIterable, Identifiable {
    case spending, plan, wealth, review

    var id: String { rawValue }

    var title: String { rawValue.capitalized }

    var symbol: String {
        switch self {
        case .spending: "creditcard"
        case .plan: "target"
        case .wealth: "building.columns"
        case .review: "tray"
        }
    }
}

enum SpendingPage: String, CaseIterable {
    case overview, transactions
}

enum PlanPage: String, CaseIterable {
    case budget, goals
}
