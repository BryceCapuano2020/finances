import FinancesKit
import SwiftUI

struct ConnectionStatusLabel: View {
    let status: ConnectionStatus
    var symbol: String?

    var body: some View {
        Label(status.label, systemImage: symbol ?? fallback)
            .font(.subheadline)
            .foregroundStyle(color)
    }

    private var fallback: String {
        switch status.tone {
        case "pos": "checkmark.circle"
        case "neg": "xmark.circle"
        case "caution": "exclamationmark.triangle"
        case "accent": "circle.dashed"
        default: "minus.circle"
        }
    }

    private var color: Color {
        switch status.tone {
        case "pos": .green
        case "neg": .red
        case "caution": .orange
        case "accent": .accentColor
        default: .secondary
        }
    }
}
