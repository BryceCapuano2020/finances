import Foundation

public enum MerchantName {
    public static func renamed(_ typed: String, shown: String, stored: String) -> String? {
        let line = typed.split(whereSeparator: \.isNewline).joined(separator: " ")
        let name = String(line.trimmingCharacters(in: .whitespacesAndNewlines).prefix(100))
        return name.isEmpty || name == shown || name == stored ? nil : name
    }
}
