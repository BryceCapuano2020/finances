import Foundation
import Observation

@MainActor
@Observable
public final class FirstRunState {
    public private(set) var view: FirstRunView?

    public init() {}

    public func checks(_ store: AppStore) -> Bool {
        view?.moving == true && !store.demo && (store.sync == .idle || store.sync == .syncing)
    }

    public func read(_ store: AppStore, preview: String? = nil) async {
        let held: FirstRunView? = await store.view("firstRun", FirstRunParams(preview: preview))
        guard !Task.isCancelled else { return }
        guard let held, held.state != nil else {
            view = nil
            return
        }
        guard held.state == "unread" else {
            view = held
            return
        }
        guard store.sync == .idle, let items = try? await store.fetch("api/plaid/items") else { return }
        let params = FirstRunParams(items: items, now: Date().ISO8601Format())
        let read: FirstRunView? = await store.view("firstRun", params)
        guard !Task.isCancelled else { return }
        view = read?.state == "unread" ? nil : read
    }
}
