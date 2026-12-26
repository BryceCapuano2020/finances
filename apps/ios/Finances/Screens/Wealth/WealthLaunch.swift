import Foundation

struct WealthLaunch {
    let range: String?
    let point: Int?
    let hide: String?
    let section: String?
    let table: Bool
    let rename: Bool
    let account: String?
    let sample: Bool

    init(defaults: UserDefaults) {
        range = defaults.string(forKey: "wealthRange")
        point = defaults.string(forKey: "wealthPoint").flatMap(Int.init)
        hide = defaults.string(forKey: "wealthHide")
        section = defaults.string(forKey: "wealthScroll")
        table = defaults.bool(forKey: "wealthTable")
        rename = defaults.bool(forKey: "wealthRename")
        account = defaults.string(forKey: "account")
        sample = defaults.bool(forKey: "sample")
    }
}
