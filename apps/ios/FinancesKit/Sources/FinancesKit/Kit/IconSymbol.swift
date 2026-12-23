public enum IconSymbol {
    static let byKey: [String: String] = [
        "home": "house", "building": "building.2", "utensils": "fork.knife", "bag": "bag", "cart": "cart",
        "zap": "bolt", "plug": "powerplug", "car": "car", "bus": "bus", "taxi": "car.side", "fuel": "fuelpump",
        "parking": "parkingsign", "coffee": "cup.and.saucer", "droplet": "drop", "wifi": "wifi", "phone": "iphone",
        "dumbbell": "dumbbell", "heart": "heart", "shirt": "tshirt", "laptop": "laptopcomputer", "ticket": "ticket",
        "plane": "airplane", "sparkles": "sparkles", "paw": "pawprint", "baby": "figure.and.child.holdinghands",
        "charity": "hands.and.sparkles", "gift": "gift", "receipt": "receipt", "cash": "banknote",
        "tax": "building.columns", "shield": "shield", "wallet": "wallet.bifold", "percent": "percent",
        "plus": "plus", "swap": "arrow.left.arrow.right", "card": "creditcard", "bank": "building.columns",
        "tv": "tv", "school": "graduationcap", "hammer": "hammer", "shapes": "square.on.circle",
        "other": "ellipsis", "help": "questionmark", "wrench": "wrench", "briefcase": "briefcase",
        "trash": "trash", "party": "party.popper", "sofa": "sofa", "puzzle": "puzzlepiece", "smile": "face.smiling",
        "activity": "waveform.path.ecg", "scale": "scalemass", "wine": "wineglass", "coins": "dollarsign.circle",
        "tag": "tag",
    ]

    public static func name(for key: String) -> String {
        byKey[key] ?? "tag"
    }
}
