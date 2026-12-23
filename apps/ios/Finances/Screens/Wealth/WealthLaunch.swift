import Foundation

struct WealthLaunch {
    let range: String?
    let point: Int?
    let investPoint: Int?
    let hide: String?
    let section: String?
    let table: Bool
    let rename: Bool
    let account: String?

    init(defaults: UserDefaults) {
        range = defaults.string(forKey: "wealthRange")
        point = defaults.string(forKey: "wealthPoint").flatMap(Int.init)
        investPoint = defaults.string(forKey: "wealthInvestPoint").flatMap(Int.init)
        hide = defaults.string(forKey: "wealthHide")
        section = defaults.string(forKey: "wealthScroll")
        table = defaults.bool(forKey: "wealthTable")
        rename = defaults.bool(forKey: "wealthRename")
        account = defaults.string(forKey: "account")
    }
}
