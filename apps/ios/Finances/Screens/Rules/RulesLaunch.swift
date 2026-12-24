import Foundation

enum RulesLaunch: String {
    case editor, new, unused, reorder

    @MainActor private static var used = false

    @MainActor static func take() -> RulesLaunch? {
        guard !used, let value = UserDefaults.standard.string(forKey: "ruleState") else { return nil }
        used = true
        return RulesLaunch(rawValue: value)
    }
}
