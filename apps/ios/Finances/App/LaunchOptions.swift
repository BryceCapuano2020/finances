import Foundation

struct LaunchOptions {
    let tab: AppTab?
    let page: String?
    let opensFirstRow: Bool

    init(defaults: UserDefaults) {
        var parts = (defaults.string(forKey: "screen") ?? "").split(separator: "/").map(String.init)
        opensFirstRow = parts.last == "first"
        if opensFirstRow { parts.removeLast() }
        page = parts.dropFirst().first
        tab = AppTab(rawValue: defaults.string(forKey: "tab") ?? parts.first ?? "")
    }
}
