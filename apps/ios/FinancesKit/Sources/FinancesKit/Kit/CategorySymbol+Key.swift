extension CategorySymbol {
    public static let byKey: [String: String] = [
        "home": "house", "building": "building.2", "utensils": "fork.knife", "bag": "bag", "cart": "cart",
        "zap": "bolt", "plug": "powerplug", "car": "car", "bus": "bus", "taxi": "car.side", "fuel": "fuelpump",
        "parking": "parkingsign", "coffee": "cup.and.saucer", "droplet": "drop", "wifi": "wifi", "phone": "phone",
        "dumbbell": "dumbbell", "heart": "heart", "shirt": "tshirt", "laptop": "laptopcomputer", "ticket": "ticket",
        "plane": "airplane", "sparkles": "sparkles", "paw": "pawprint", "baby": "figure.and.child.holdinghands",
        "charity": "hands.sparkles", "gift": "gift", "receipt": "scroll", "cash": "banknote",
        "tax": "building.columns", "shield": "shield", "wallet": "wallet.bifold", "percent": "percent",
        "plus": "plus.circle", "swap": "arrow.left.arrow.right", "card": "creditcard", "bank": "building.columns",
        "tv": "tv", "school": "graduationcap", "hammer": "hammer", "shapes": "square.on.circle",
        "other": "ellipsis.circle", "help": "questionmark.circle", "wrench": "wrench.adjustable",
        "briefcase": "briefcase", "trash": "trash", "party": "party.popper", "sofa": "sofa",
        "puzzle": "puzzlepiece", "smile": "face.smiling", "activity": "figure.run", "scale": "scalemass",
        "wine": "wineglass", "coins": "dollarsign.circle", "tag": "tag",
    ]

    public static func name(forKey key: String?) -> String {
        key.flatMap { byKey[$0] } ?? "questionmark.circle"
    }
}
