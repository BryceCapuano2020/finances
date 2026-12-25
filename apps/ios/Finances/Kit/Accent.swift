import FinancesKit
import SwiftUI
import UIKit

struct AccentTrait: UITraitDefinition {
    static let defaultValue: AccentColors? = nil
    static let affectsColorAppearance = true
}

extension UITraitCollection {
    var accent: AccentColors? { self[AccentTrait.self] }
}

extension UIMutableTraits {
    var accent: AccentColors? {
        get { self[AccentTrait.self] }
        set { self[AccentTrait.self] = newValue }
    }
}

private struct AccentKey: EnvironmentKey, UITraitBridgedEnvironmentKey {
    static let defaultValue: AccentColors? = nil

    static func read(from traitCollection: UITraitCollection) -> AccentColors? { traitCollection.accent }

    static func write(to mutableTraits: inout UIMutableTraits, value: AccentColors?) { mutableTraits.accent = value }
}

extension EnvironmentValues {
    var accent: AccentColors? {
        get { self[AccentKey.self] }
        set { self[AccentKey.self] = newValue }
    }
}

extension UIColor {
    convenience init(hex: String) {
        let value = UInt32(hex.dropFirst(), radix: 16) ?? 0
        self.init(
            red: CGFloat(value >> 16 & 0xFF) / 255,
            green: CGFloat(value >> 8 & 0xFF) / 255,
            blue: CGFloat(value & 0xFF) / 255,
            alpha: 1
        )
    }

    static func accent(_ colors: AccentColors) -> UIColor {
        UIColor { UIColor(hex: $0.userInterfaceStyle == .dark ? colors.dark : colors.light) }
    }
}

extension Color {
    static let brand = Color(uiColor: UIColor { traits in
        guard let colors = traits.accent else { return UIColor(named: "Accent")?.resolvedColor(with: traits) ?? .tintColor }
        return UIColor.accent(colors).resolvedColor(with: traits)
    })
}
