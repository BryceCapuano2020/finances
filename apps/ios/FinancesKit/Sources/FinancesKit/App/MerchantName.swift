import Foundation

public enum MerchantName {
    public static func cut(_ name: String) -> String {
        var units = 0
        return String(name.prefix { character in
            units += character.utf16.count
            return units <= 100
        })
    }

    public static func renamed(_ typed: String, shown: String, stored: String) -> String? {
        let line = typed.split(whereSeparator: \.isNewline).joined(separator: " ")
        let name = cut(line.trimmingCharacters(in: .whitespacesAndNewlines))
        return name.isEmpty || name == shown || name == stored ? nil : name
    }
}
