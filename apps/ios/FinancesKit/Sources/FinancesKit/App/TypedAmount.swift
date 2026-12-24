public enum TypedAmount {
    public static func ungrouped(_ new: String, after old: String) -> String {
        guard new != old, old.contains(",") else { return new }
        return new.replacingOccurrences(of: ",", with: "")
    }
}
