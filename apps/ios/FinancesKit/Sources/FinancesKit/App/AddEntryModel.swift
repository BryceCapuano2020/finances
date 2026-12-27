import Foundation
import Observation

@MainActor @Observable
public final class AddEntryModel {
    public var form: EntryForm {
        didSet {
            if form != oldValue { error = nil }
        }
    }
    public private(set) var error: String?
    public private(set) var busy = false

    public init(seed: String = UUID().uuidString.lowercased(), at: Int = Int(Date.now.timeIntervalSince1970 * 1000)) {
        form = EntryForm(seed: seed, at: at)
    }

    public func pin(_ view: AddEntryView) {
        if form.date.isEmpty { form.date = view.date }
        if form.account.isEmpty { form.account = view.account }
    }

    public func save(in store: AppStore) async -> Bool {
        guard !busy else { return false }
        busy = true
        defer { busy = false }
        error = nil
        do {
            try await store.apply("addEntry", form)
            return true
        } catch SharedLogicError.failed(let message) {
            error = message
        } catch {
            self.error = Self.words(for: error)
        }
        return false
    }

    private static func words(for error: Error) -> String {
        switch AppStore.sync(for: error) {
        case .failed(let message): message
        case .offline: "Offline"
        case .expired: "Access expired"
        default: "Not added"
        }
    }
}
