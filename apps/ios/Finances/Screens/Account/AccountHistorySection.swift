import FinancesKit
import SwiftUI

struct AccountHistorySection: View {
    @Environment(AppStore.self) private var store
    let history: [AccountPageView.Change]?
    let failed: Bool
    @State private var all = false
    @State private var refused: String?
    @State private var busy: String?
    @State private var done: Set<String> = []

    private static let shown = 3

    var body: some View {
        Section {
            if let history {
                if history.isEmpty { EmptyLine(text: "No changes yet") }
                ForEach(all ? history : Array(history.prefix(Self.shown))) { line($0) }
                if history.count > Self.shown, !all {
                    Button("Show all") { all = true }
                }
            } else if failed {
                ErrorLine(text: "Can't load")
            } else {
                ProgressView().frame(maxWidth: .infinity)
            }
        } header: {
            SectionTitle("History")
        }
        .alert(refused ?? "", isPresented: Binding(get: { refused != nil }, set: { if !$0 { refused = nil } })) {
            Button("OK", role: .cancel) {}
        }
    }

    private func line(_ change: AccountPageView.Change) -> some View {
        HStack(alignment: .firstTextBaseline, spacing: 10) {
            Text(change.date).font(.footnote).foregroundStyle(.secondary).monospacedDigit()
            VStack(alignment: .leading, spacing: 2) {
                if let field = change.field {
                    Text(field).font(.footnote).foregroundStyle(.secondary)
                }
                FlowLayout(spacing: 6) {
                    if let from = change.from {
                        Text(from)
                        Image(systemName: "arrow.right").font(.caption).accessibilityLabel("to")
                    }
                    Text(change.to)
                }
                Text(change.actor).font(.footnote).foregroundStyle(.secondary)
            }
            .strikethrough(change.undone)
            .frame(maxWidth: .infinity, alignment: .leading)
            if change.undone {
                Text("Undone").font(.footnote).foregroundStyle(.secondary)
            } else if change.canUndo, !done.contains(change.id) {
                Button("Undo") { undo(change) }
                    .buttonStyle(.borderless)
                    .frame(minWidth: 44, minHeight: 44)
                    .disabled(busy != nil)
                    .accessibilityLabel("Undo \(change.what)")
            }
        }
    }

    private func undo(_ change: AccountPageView.Change) {
        busy = change.id
        Task {
            do {
                if try await !store.undoChange(change.id) { refused = "Some rows were not undone" }
                done.insert(change.id)
            } catch ApiError.status(409) {
                refused = "That item changed since. Nothing was undone."
            } catch {
                refused = "Could not undo. Try again."
            }
            busy = nil
        }
    }
}
