import FinancesKit
import SwiftUI

struct ReviewScreen: View {
    @Environment(AppStore.self) private var store
    @State private var view: ReviewView?
    @State private var place = ReviewPlace()
    @State private var gate = ReviewGate()
    @State private var made: [Int] = []
    @State private var confirmed = 0
    @State private var picking: Picking?
    @State private var launch = UserDefaults.standard.string(forKey: "reviewState")

    private struct Picking: Identifiable {
        let id: String
        var current: String?
    }

    private struct Key: Hashable {
        let revision: Int
        let moves: Int
    }

    var body: some View {
        ScreenList {
            if let view {
                if let card = view.card {
                    progress(view)
                    Section {
                        ReviewCard(card: card) { act($0, on: card) }
                            .swipeActions(edge: .leading) { swipe(card) }
                    }
                    steps(view)
                } else if let done = view.done {
                    ReviewDone(done: done)
                }
                if !view.next.isEmpty {
                    ReviewNext(next: view.next) { go($0) }
                }
                if !view.insights.isEmpty {
                    ReviewInsights(insights: view.insights) { key in
                        Task { try? await store.dismissInsight(key) }
                    }
                }
            } else if store.hasData || store.sync == .syncing {
                ProgressView().frame(maxWidth: .infinity)
            } else {
                EmptyLine(text: "No data")
            }
        }
        .navigationTitle("Review")
        .refreshable { await store.load(demo: store.demo) }
        .task(id: store.hasData) { await store.loadLists() }
        .toolbar {
            ToolbarItem(placement: .topBarTrailing) {
                Button("Undo", systemImage: "arrow.uturn.backward") {
                    guard let token = made.popLast() else { return }
                    Task {
                        do { try await store.undo(token: token) } catch { made.append(token) }
                    }
                }
                .disabled(made.isEmpty)
            }
        }
        .task(id: Key(revision: store.revision, moves: place.moves)) { await load() }
        .onChange(of: store.undone) {
            guard let undone = store.undone else { return }
            made.removeAll { $0 == undone.token }
            if let index = view?.visit.firstIndex(where: { $0.id == undone.row }) { go(index) }
        }
        .onChange(of: store.demo) { reset() }
        .sensoryFeedback(.success, trigger: confirmed)
        .sheet(item: $picking) { target in
            CategoryPickerSheet(current: target.current) { category in
                guard let category, let card = view?.card, card.id == target.id else { return }
                run(card) {
                    try await store.patch([card.id], RowPatch(categoryId: .some(category), reviewed: true), applied: $0)
                }
            }
        }
    }

    @ViewBuilder
    private func swipe(_ card: ReviewView.Card) -> some View {
        if let confirm = card.actions.first(where: { $0.type == "confirm" }) {
            Button(confirm.label, systemImage: "checkmark") { act(.action(confirm), on: card) }
                .tint(.accentColor)
        }
    }

    private func progress(_ view: ReviewView) -> some View {
        Section {
            VStack(alignment: .leading, spacing: 8) {
                if let count = view.count {
                    HStack(spacing: 4) {
                        Text(count.value, format: .number).font(.headline).monospacedDigit()
                        Text(count.label).font(.subheadline).foregroundStyle(.secondary)
                    }
                }
                HStack(spacing: 2) {
                    ForEach(Array(view.progress.enumerated()), id: \.offset) { _, state in
                        Capsule()
                            .fill(state == "done" ? AnyShapeStyle(.tint.opacity(0.5))
                                : state == "current" ? AnyShapeStyle(.tint) : AnyShapeStyle(.quaternary))
                            .frame(height: 4)
                    }
                }
                .accessibilityHidden(true)
            }
            .listRowBackground(Color.clear)
            .listRowInsets(EdgeInsets(top: 0, leading: 4, bottom: 0, trailing: 4))
        }
        .listSectionSpacing(.compact)
    }

    private func steps(_ view: ReviewView) -> some View {
        Section {
            HStack {
                step("Previous", "chevron.left", to: (view.cursor ?? 0) - 1, on: view.canPrevious)
                Spacer()
                step("Next", "chevron.right", to: (view.cursor ?? 0) + 1, on: view.canNext, trailing: true)
            }
            .buttonStyle(.borderless)
            .frame(minHeight: 44)
            .listRowBackground(Color.clear)
            .listRowInsets(EdgeInsets(top: 0, leading: 8, bottom: 0, trailing: 8))
        }
        .listSectionSpacing(.compact)
    }

    private func step(_ title: String, _ symbol: String, to index: Int, on: Bool, trailing: Bool = false) -> some View {
        Button { go(index) } label: {
            HStack(spacing: 4) {
                if !trailing { Image(systemName: symbol) }
                Text(title)
                if trailing { Image(systemName: symbol) }
            }
            .foregroundStyle(on ? AnyShapeStyle(.tint) : AnyShapeStyle(Color(.tertiaryLabel)))
            .frame(minWidth: 44, minHeight: 44)
        }
        .disabled(!on)
    }

    private func go(_ index: Int) {
        place.go(to: index)
    }

    private func reset() {
        view = nil
        place = ReviewPlace()
        made = []
        gate = ReviewGate()
    }

    private func load() async {
        let params = place.params(view?.visit)
        guard let next: ReviewView = await store.view("review", params), !Task.isCancelled else {
            if !store.hasData { reset() }
            return
        }
        guard place.took(next, asked: params) else { return }
        view = next
        gate.show(next.card?.id)
        await runLaunch(next)
    }

    private func act(_ command: ReviewCommand, on card: ReviewView.Card) {
        switch command {
        case .other:
            guard gate.begin(card.id) else { return }
            gate.end()
            picking = Picking(id: card.id, current: card.picks.first(where: \.selected)?.categoryId)
        case .action(let action):
            guard let set = action.patch else { return act(.other, on: card) }
            run(card) { applied in
                switch action.type {
                case "rule": try await store.rule(card.id, visit: view?.visit ?? [], applied: applied)
                case "confirm": try await store.patch([card.id], set, verb: "confirm", applied: applied)
                default: try await store.patch([card.id], set, applied: applied)
                }
            }
        case .pick(let pick):
            guard let set = pick.patch else { return }
            run(card) { try await store.patch([card.id], set, applied: $0) }
        case .payback(let match):
            run(card) {
                try await store.payback(card.id, chargeId: match.chargeId, paybackId: match.paybackId, applied: $0)
            }
        }
    }

    private func run(_ card: ReviewView.Card, _ save: @escaping (@escaping AppStore.Applied) async throws -> Void) {
        guard let index = view?.cursor, gate.begin(card.id) else { return }
        place.acted(at: index)
        confirmed += 1
        Task {
            var token: Int?
            do {
                try await save {
                    token = $0
                    made.append($0)
                }
                gate.end()
            } catch {
                made.removeAll { $0 == token }
                go(index)
                gate.end()
            }
        }
    }

    private func runLaunch(_ shown: ReviewView) async {
        guard let state = launch else { return }
        launch = nil
        switch state {
        case "payback":
            if let index = shown.visit.firstIndex(where: { $0.kind == "payback" }) { go(index) }
        case "done":
            place.acted(at: shown.cursor ?? 0)
            try? await store.patch(shown.visit.map(\.id), RowPatch(reviewed: true, countAsSpending: .some(true)))
            store.dismissUndo()
        case "undo":
            if let card = shown.card, let action = card.actions.first {
                try? await Task.sleep(for: ReviewGate.settle)
                act(.action(action), on: card)
            }
        default:
            if let index = shown.visit.firstIndex(where: { $0.kind == state }) { go(index) }
        }
    }
}
