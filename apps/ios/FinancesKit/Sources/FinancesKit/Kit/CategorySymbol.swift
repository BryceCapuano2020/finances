public enum CategorySymbol {
    static let byKeyword: [(String, String)] = [
        ("grocer", "cart"), ("dining", "fork.knife"), ("restaurant", "fork.knife"), ("coffee", "cup.and.saucer"),
        ("gas", "fuelpump"), ("auto", "car"), ("transport", "car"), ("travel", "airplane"),
        ("rent", "house"), ("mortgage", "house"), ("home", "house"), ("utilit", "bolt"),
        ("phone", "iphone"), ("internet", "wifi"), ("insurance", "shield"), ("health", "heart"),
        ("medical", "cross.case"), ("gym", "figure.run"), ("fitness", "figure.run"), ("shopping", "bag"),
        ("cloth", "tshirt"), ("entertain", "tv"), ("subscript", "repeat"), ("gift", "gift"),
        ("pet", "pawprint"), ("child", "figure.and.child.holdinghands"), ("educat", "book"),
        ("tax", "building.columns"), ("paycheck", "dollarsign"), ("salary", "dollarsign"), ("interest", "percent"),
    ]

    public static func name(for category: CategoryRef?) -> String {
        guard let category else { return "questionmark.circle" }
        if category.kind == .transfer { return "arrow.left.arrow.right" }
        let text = "\(category.name) \(category.group)".lowercased()
        if let match = byKeyword.first(where: { text.contains($0.0) }) { return match.1 }
        return category.kind == .income ? "dollarsign" : "tag"
    }
}
