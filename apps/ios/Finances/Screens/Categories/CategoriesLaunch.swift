import Foundation

struct CategoriesLaunch {
    enum State: String { case add, edit, merge, undo }

    let state: State

    init?(defaults: UserDefaults) {
        guard let state = defaults.string(forKey: "categoryState").flatMap(State.init) else { return nil }
        self.state = state
    }
}
