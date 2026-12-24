public enum TodayLabel {
    public enum Corner: CaseIterable, Sendable {
        case topLeading, bottomTrailing, topTrailing, bottomLeading
    }

    private static let widthShare = 0.13
    private static let heightShare = 0.11

    public static func corner(
        spent: [Int], reference: [Int], projected: [Int], plan: Int?,
        bottom: Double, top: Double, first: Int, last: Int
    ) -> Corner {
        guard let end = spent.last else { return .topLeading }
        let day = Double(spent.count - 1)
        let y = Double(end)
        let width = Double(last - first) * widthShare
        let height = (top - bottom) * heightShare
        let lines = [(reference, 0.0), (projected, day)]
        return Corner.allCases.first { corner in
            let right = corner == .bottomTrailing || corner == .topTrailing
            let above = corner == .topLeading || corner == .topTrailing
            if right, day + width > Double(last) { return false }
            let x = right ? day...(day + width) : (day - width)...day
            let band = above ? y...(y + height) : (y - height)...y
            if let plan, band.contains(Double(plan)) { return false }
            return !lines.contains { crosses($0.0, from: $0.1, x, band) }
        } ?? .topLeading
    }

    private static func crosses(
        _ line: [Int], from start: Double, _ x: ClosedRange<Double>, _ band: ClosedRange<Double>
    ) -> Bool {
        guard line.count > 1 else { return false }
        let low = max(x.lowerBound, start)
        let high = min(x.upperBound, start + Double(line.count - 1))
        guard low <= high else { return false }
        func value(_ at: Double) -> Double {
            let offset = at - start
            let index = min(Int(offset), line.count - 2)
            let part = offset - Double(index)
            return Double(line[index]) * (1 - part) + Double(line[index + 1]) * part
        }
        let inner = stride(from: low.rounded(.up), through: high, by: 1)
        let values = ([low, high] + Array(inner)).map(value)
        return values.max()! >= band.lowerBound && values.min()! <= band.upperBound
    }
}
