import FinancesKit
import SwiftUI

struct ReviewScreen: View {
    @Environment(AppStore.self) private var store
    @State private var view: ReviewView?
    @State private var cursor: Int?
    @State private var after: Int?
    @State private var moves = 0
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
                    }
                    steps(view)
                } else if let done = view.done {
                    ReviewDone(done: done)
                }
                if !view.next.isEmpty {
                    ReviewNext(next: view.next) { go($0) }
                }
            } else if store.hasData || store.sync == .syncing {
                ProgressView().frame(maxWidth: .infinity)
            } else {
                EmptyLine(text: "No data yet")
            }
        }
        .navigationTitle("Review")
        .toolbar {
            ToolbarItem(placement: .topBarTrailing) {
                Button("Undo", systemImage: "arrow.uturn.backward") {
                    guard let token = made.popLast() else { return }
                    Task { try? await store.undo(token: token) }
                }
                .disabled(made.isEmpty)
            }
        }
        .task(id: Key(revision: store.revision, moves: moves)) { await load() }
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
                    try await store.patch([card.id], RowPatch(categoryId: .some(category), reviewed: true))
                }
            }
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
                Button("Previous", systemImage: "chevron.left") { go((view.cursor ?? 0) - 1) }
                    .disabled(!view.canPrevious)
                Spacer()
                Button { go((view.cursor ?? 0) + 1) } label: {
                    HStack(spacing: 4) {
                        Text("Next")
                        Image(systemName: "chevron.right")
                    }
                }
                .disabled(!view.canNext)
            }
            .buttonStyle(.borderless)
            .frame(minHeight: 44)
        }
        .listSectionSpacing(.compact)
    }

    private func go(_ index: Int) {
        cursor = index
        after = nil
        moves += 1
    }

    private func reset() {
        view = nil
        cursor = nil
        after = nil
        made = []
        gate = ReviewGate()
    }

    private func load() async {
        let params = ReviewParams(visit: view?.visit, cursor: cursor, after: after)
        guard let next: ReviewView = await store.view("review", params), !Task.isCancelled else {
            if !store.hasData { reset() }
            return
        }
        view = next
        cursor = next.cursor
        after = nil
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
            run(card) {
                switch action.type {
                case "rule": try await store.rule(card.id, visit: view?.visit ?? [])
                case "confirm": try await store.patch([card.id], set, verb: "confirm")
                default: try await store.patch([card.id], set)
                }
            }
        case .pick(let pick):
            guard let set = pick.patch else { return }
            run(card) { try await store.patch([card.id], set) }
        case .payback(let match):
            run(card) {
                try await store.payback(card.id, chargeId: match.chargeId, paybackId: match.paybackId)
            }
        }
    }

    private func run(_ card: ReviewView.Card, _ save: @escaping () async throws -> Int?) {
        guard let index = view?.cursor, gate.begin(card.id) else { return }
        after = index
        confirmed += 1
        Task {
            do {
                if let token = try await save() { made.append(token) }
                gate.end()
            } catch {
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
            _ = try? await store.patch(shown.visit.map(\.id), RowPatch(reviewed: true, countAsSpending: .some(true)))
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
