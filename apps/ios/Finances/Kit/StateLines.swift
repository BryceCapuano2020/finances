import FinancesKit
import SwiftUI

struct EmptyLine: View {
    let text: String

    var body: some View {
        Text(text)
            .foregroundStyle(.secondary)
    }
}

struct HistoryFailedLines: View {
    @Environment(AppStore.self) private var store

    var body: some View {
        ErrorLine(text: "Could not load this period")
        Button("Retry") { Task { await store.loadHistory(retry: true) } }
            .frame(minHeight: 44)
    }
}

struct ErrorLine: View {
    let text: String

    var body: some View {
        Label(text, systemImage: "exclamationmark.triangle")
            .foregroundStyle(.red)
    }
}
