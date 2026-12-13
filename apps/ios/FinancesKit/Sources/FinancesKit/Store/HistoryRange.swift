private let monthsBack = 12

func historyStart(today: String) -> String {
    let parts = today.split(separator: "-").compactMap { Int($0) }
    let months = parts[0] * 12 + (parts[1] - 1) - monthsBack
    let month = String(months % 12 + 1)
    return "\(months / 12)-\(month.count == 1 ? "0" + month : month)-01"
}
