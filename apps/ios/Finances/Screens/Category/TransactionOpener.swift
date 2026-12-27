import SwiftUI

struct TransactionOpener<Content: View>: View {
    @ViewBuilder let content: (@escaping (String) -> Void) -> Content
    @Environment(\.inSheet) private var inSheet
    @Environment(\.push) private var push
    @State private var opened: OpenedTransaction?

    var body: some View {
        content { id in
            if inSheet { push(.transaction(id)) } else { opened = OpenedTransaction(id: id) }
        }
        .sheet(item: $opened) { TransactionSheet(id: $0.id) }
    }
}
