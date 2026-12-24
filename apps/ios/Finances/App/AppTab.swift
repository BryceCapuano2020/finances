enum AppTab: String, CaseIterable, Identifiable {
    case spending, review, budget, wealth, settings

    var id: String { rawValue }

    var title: String { rawValue.capitalized }

    var symbol: String {
        switch self {
        case .spending: "creditcard"
        case .review: "tray"
        case .budget: "chart.pie"
        case .wealth: "building.columns"
        case .settings: "gearshape"
        }
    }
}

enum SpendingPage: String, CaseIterable {
    case overview, cashflow, transactions
}
