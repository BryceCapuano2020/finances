import FinancesKit
import SwiftUI

extension Binding where Value == String {
    var asTyped: Binding<String> {
        Binding(
            get: { TypedAmount.shown(wrappedValue, .current) },
            set: { wrappedValue = TypedAmount.read($0, .current) })
    }
}

extension View {
    func ungrouping(_ text: Binding<String>) -> some View {
        onChange(of: text.wrappedValue) { old, new in
            let typed = TypedAmount.ungrouped(new, after: old, .current)
            if typed != new { text.wrappedValue = typed }
        }
        .onReceive(NotificationCenter.default.publisher(for: UITextField.textDidBeginEditingNotification)) { note in
            guard let field = note.object as? UITextField, field.keyboardType == .decimalPad else { return }
            DispatchQueue.main.async { field.selectAll(nil) }
        }
    }
}
