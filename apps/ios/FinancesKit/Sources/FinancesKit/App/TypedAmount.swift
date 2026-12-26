import Foundation

public enum TypedAmount {
    public static func read(_ typed: String, _ locale: Locale) -> String {
        let decimal = Character(locale.decimalSeparator ?? ".")
        let group = Character(locale.groupingSeparator ?? ",")
        return String(typed.map { (mark: Character) -> Character in
            if mark == decimal { return "." }
            if mark == group || mark == "." || (group.isWhitespace && mark.isWhitespace) { return "," }
            return mark
        })
    }

    public static func shown(_ core: String, _ locale: Locale) -> String {
        let decimal = Character(locale.decimalSeparator ?? ".")
        let group = Character(locale.groupingSeparator ?? ",")
        return String(core.map { (mark: Character) -> Character in
            if mark == "." { return decimal }
            return mark == "," ? group : mark
        })
    }

    public static func ungrouped(_ new: String, after old: String, _ locale: Locale) -> String {
        let group = locale.groupingSeparator ?? ","
        guard new != old, old.contains(group) else { return new }
        return new.replacingOccurrences(of: group, with: "")
    }
}
