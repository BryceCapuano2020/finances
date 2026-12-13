import Foundation

struct LaunchOptions {
    let tab: AppTab?
    let screen: [String]

    init(defaults: UserDefaults) {
        screen = (defaults.string(forKey: "screen") ?? "").split(separator: "/").map(String.init)
        tab = AppTab(rawValue: defaults.string(forKey: "tab") ?? screen.first ?? "")
    }

    var page: String? { screen.dropFirst().first }
    var opensFirstRow: Bool { screen.last == "first" }
    var opensSettings: Bool { screen.first == "settings" }
}
