import FinancesKit
import SwiftUI

struct StatusSection: View {
    let status: RoomsModel.Status
    let openSettings: () -> Void

    var body: some View {
        switch status {
        case .ready:
            EmptyView()
        case .loading:
            Section { ProgressView() }
        case .needsCredentials:
            Section { Button("Add service token", action: openSettings) }
        case .expired:
            Section { Button("Access expired", systemImage: "exclamationmark.triangle", action: openSettings) }
        case .failed(let message):
            Section { Text(message).foregroundStyle(.red) }
        }
    }
}
