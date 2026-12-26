import FinancesKit
import Foundation
import Observation

@MainActor
@Observable
final class ActivityModel {
    enum Status {
        case loading, ready, failed
    }

    var view: ActivityView?
    private(set) var status = Status.loading
    private(set) var busy: ActivityOp?
    private(set) var message: Message?
    private var pages: [String] = []
    private var banks: String?
    private var connections: String?
    private var ops: [ActivityOp] = []
    private let ask = RunAsk()
    private var skipped: [String: Int] = [:]
    private var connection: String?
    private var loadingMore = false
    private var generation = 0

    struct Message: Equatable {
        let id = UUID()
        let text: String
    }

    init(connection: String?) {
        self.connection = connection
    }

    func params(demo: Bool) -> ActivityParams {
        ActivityParams(
            demo: demo, connection: connection, pages: demo ? [] : pages, banks: banks,
            connections: connections, ops: demo ? ops : [], skipped: demo ? [:] : skipped
        )
    }

    func clearFilter(_ store: AppStore) async {
        connection = nil
        pages = []
        view = nil
        await load(store)
    }

    func load(_ store: AppStore) async {
        guard store.hasData else { return }
        guard !store.demo else {
            status = .ready
            return
        }
        generation += 1
        let current = generation
        if pages.isEmpty { status = .loading }
        do {
            let fresh = try await read(store, until: view?.oldest)
            let banks = try? await store.fetch("api/plaid/items")
            var connections: String?
            if connection != nil { connections = try? await store.fetch("api/connections") }
            guard current == generation else { return }
            pages = fresh
            self.banks = banks ?? self.banks
            self.connections = connections ?? self.connections
            status = .ready
        } catch {
            guard current == generation else { return }
            status = pages.isEmpty ? .failed : .ready
        }
    }

    private func read(_ store: AppStore, until oldest: String?) async throws -> [String] {
        var got: [String] = []
        while true {
            var probe = params(demo: false)
            probe.pages = got
            guard let shown: ActivityView = await store.view("activity", probe) else { return got }
            if !got.isEmpty, oldest.map({ shown.ids.contains($0) }) ?? true { return got }
            guard let path = shown.next, let body = try await store.fetch(path) else { return got }
            got.append(body)
        }
    }

    func more(_ store: AppStore) async {
        guard !loadingMore, let path = view?.next, !store.demo else { return }
        loadingMore = true
        defer { loadingMore = false }
        let current = generation
        do {
            guard let body = try await store.fetch(path), current == generation else { return }
            pages.append(body)
        } catch {
            show(Self.text(for: error))
        }
    }

    var asked: RunAsk.Asked? { ask.asked }

    func act(_ action: ActivityAction, _ store: AppStore) async {
        guard busy == nil, !ask.asks(action) else { return }
        busy = action.op
        defer { busy = nil }
        guard !store.demo else { return await rehearse(action.op, store) }
        do {
            if action.op.kind == "run" {
                let result = try await ask.undo(action, in: store)
                await settle(action.op, result.map { ($0.ok, $0.skipped, $0.toast) }, store)
            } else {
                let result = try await store.activityChange(action)
                await settle(action.op, result.map { ($0.ok, $0.skipped, $0.toast) }, store)
            }
        } catch {
            show(Self.text(for: error))
        }
    }

    func confirm(_ op: ActivityOp, _ store: AppStore) async {
        guard busy == nil else { return }
        busy = op
        defer { busy = nil }
        guard !store.demo else {
            ask.cancel()
            return await rehearse(op, store)
        }
        do {
            let result = try await ask.confirmRunUndo(in: store)
            await settle(op, result.map { ($0.ok, $0.skipped, $0.toast) }, store)
        } catch {
            show(Self.text(for: error))
        }
    }

    func cancel() {
        ask.cancel()
    }

    private func rehearse(_ op: ActivityOp, _ store: AppStore) async {
        ops.append(op)
        show(await store.activityDemo(ops)?.toast)
    }

    private func settle(_ op: ActivityOp, _ result: (ok: Bool, skipped: Int, toast: String?)?, _ store: AppStore) async {
        if let result, result.ok, result.skipped > 0, let key = op.key {
            skipped[key] = result.skipped
        }
        show(result?.toast)
        await load(store)
        await store.reload()
    }

    func dismissMessage() {
        message = nil
    }

    private func show(_ text: String?) {
        message = text.map { Message(text: $0) }
    }

    private static func text(for error: Error) -> String {
        switch error {
        case ApiError.offline: "Offline"
        case ApiError.expired: "Access expired"
        default: "Request failed"
        }
    }
}
