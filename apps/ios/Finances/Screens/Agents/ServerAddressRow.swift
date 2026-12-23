import FinancesKit
import SwiftUI

struct ServerAddressRow: View {
    @Environment(AppStore.self) private var store
    @State private var copied = false

    var body: some View {
        if let address = store.serverURL?.appending(path: "mcp").absoluteString {
            HStack {
                Text(address)
                    .font(.footnote.monospaced())
                    .textSelection(.enabled)
                Spacer()
                Button(copied ? "Copied" : "Copy", systemImage: copied ? "checkmark" : "doc.on.doc") {
                    UIPasteboard.general.string = address
                    copied = true
                }
                .labelStyle(.iconOnly)
                .frame(minWidth: 44, minHeight: 44)
                .buttonStyle(.borderless)
            }
        }
    }
}
