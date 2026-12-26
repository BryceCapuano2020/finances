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
        guard new != old, isGrouped(old, by: group, locale.decimalSeparator ?? ".") else { return new }
        return new.replacingOccurrences(of: group, with: "")
    }

    private static func isGrouped(_ text: String, by group: String, _ decimal: String) -> Bool {
        let whole = text.components(separatedBy: decimal)[0]
        let digits = whole.components(separatedBy: group).map { $0.filter(\.isNumber).count }
        return digits.count > 1 && (1...3).contains(digits[0]) && digits.dropFirst().allSatisfy { $0 == 3 }
    }
}
