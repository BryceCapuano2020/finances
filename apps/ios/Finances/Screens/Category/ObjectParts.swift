import FinancesKit
import SwiftUI

func launchState(_ key: String) -> String? {
    #if DEBUG
    UserDefaults.standard.string(forKey: key)
    #else
    nil
    #endif
}

struct OpenedTransaction: Identifiable {
    let id: String
}

struct ObjectRowButton: View {
    let row: TransactionRowData
    var showsDate = false
    var pageName: String?
    var pageCategory: String?
    let open: (String) -> Void

    var body: some View {
        Button { open(row.opens ?? row.id) } label: {
            TransactionRow(row: row, showsDate: showsDate, pageName: pageName, pageCategory: pageCategory)
                .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .listRowInsets(.row)
    }
}

struct ObjectHeading: View {
    let icon: String?
    let figure: ObjectFigure?
    var chip: CompareBadge?
    var over: String?
    var initials: String?

    var body: some View {
        HStack(spacing: 12) {
            if let initials {
                AccountLogo(logo: nil, initials: initials, venmo: false, size: 44)
            } else {
                CategoryIcon(key: icon, size: 44)
            }
            if let figure {
                ViewThatFits(in: .horizontal) {
                    HStack(alignment: .bottom, spacing: 12) {
                        value(figure)
                        badge
                    }
                    VStack(alignment: .leading, spacing: 4) {
                        value(figure)
                        badge
                    }
                }
            }
        }
    }

    private func value(_ figure: ObjectFigure) -> some View {
        Figure(label: figure.label) {
            Text(figure.value).foregroundStyle(figure.tone.color)
        }
    }

    @ViewBuilder private var badge: some View {
        if let over {
            Text(over)
                .font(.subheadline.weight(.medium))
                .monospacedDigit()
                .foregroundStyle(.red)
                .padding(.horizontal, 8)
                .padding(.vertical, 3)
                .background(Color.red.opacity(0.14), in: Capsule())
                .fixedSize()
        } else if let chip {
            HStack(spacing: 3) {
                Image(systemName: chip.arrow == "down" ? "arrow.down" : "arrow.up")
                Text(chip.amount)
            }
                .font(.subheadline.weight(.medium))
                .monospacedDigit()
                .foregroundStyle(chip.tone == "pos" ? Color.green : .primary)
                .padding(.horizontal, 8)
                .padding(.vertical, 3)
                .background(Color.primary.opacity(0.08), in: Capsule())
                .fixedSize()
                .accessibilityElement(children: .ignore)
                .accessibilityLabel("\(chip.arrow == "down" ? "Down" : "Up") \(chip.amount) versus \(chip.versus)")
        }
    }
}

struct ObjectHistorySection: View {
    @Environment(AppStore.self) private var store
    let kind: String
    let id: String
    @State private var view: ObjectHistoryView?
    @State private var failed = false
    @State private var all = false
    @State private var busy: String?
    @State private var refusal = ""
    @State private var refused = false
    @State private var attempt = 0
    private static let shown = 3

    private struct Key: Hashable {
        let revision: Int
        let attempt: Int
    }

    var body: some View {
        Section {
            if failed {
                Button("Retry", systemImage: "exclamationmark.triangle") { attempt += 1 }
            } else if let view {
                if let empty = view.empty { EmptyLine(text: empty) }
                ForEach(all ? view.rows : Array(view.rows.prefix(Self.shown))) { line($0) }
                if !all, view.rows.count > Self.shown {
                    Button("Show all") { all = true }
                }
            } else {
                ProgressView().frame(maxWidth: .infinity)
            }
        } header: {
            SectionTitle("History")
        }
        .task(id: Key(revision: store.revision, attempt: attempt)) { await load() }
        .alert(refusal, isPresented: $refused) {
            Button("OK", role: .cancel) {}
        }
    }

    private func line(_ row: ObjectHistoryView.Row) -> some View {
        HStack(spacing: 8) {
            VStack(alignment: .leading, spacing: 3) {
                HStack(spacing: 4) {
                    if let field = row.field { Text(field).foregroundStyle(.secondary) }
                    if let from = row.from {
                        Text(from)
                        Image(systemName: "arrow.right").font(.caption).accessibilityLabel("to")
                    }
                    if let to = row.to { Text(to) }
                }
                .lineLimit(2)
                HStack(spacing: 8) {
                    Text(row.date)
                    Text(row.actor)
                }
                .font(.footnote)
                .foregroundStyle(.secondary)
            }
            Spacer(minLength: 0)
            if let state = row.state {
                Text(state).font(.footnote).foregroundStyle(.secondary)
            } else if row.undo {
                Button("Undo") { undo(row.id) }
                    .buttonStyle(.borderless)
                    .frame(minWidth: 44, minHeight: 44)
                    .disabled(busy != nil)
                    .accessibilityLabel("Undo \(row.what)")
            }
        }
        .frame(minHeight: 44)
    }

    private func undo(_ change: String) {
        busy = change
        Task {
            do {
                if try await !store.undoChange(change) { refuse("Some rows were not undone") }
            } catch {
                refuse("Undo failed")
            }
            busy = nil
            attempt += 1
        }
    }

    private func refuse(_ text: String) {
        refusal = text
        refused = true
    }

    private func load() async {
        do {
            let page = try await store.history(kind, id)
            view = await store.view("objectHistory", HistoryParams(kind: kind, id: id, page: page))
            failed = false
        } catch {
            if !Task.isCancelled { failed = true }
        }
    }
}
