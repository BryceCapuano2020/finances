import FinancesKit
import SwiftUI

private struct ViewLoader<Params: Encodable & Sendable & Hashable, Value: Decodable & Sendable>: ViewModifier {
    @Environment(AppStore.self) private var store
    let name: String
    let params: Params?
    @Binding var value: Value?
    let history: Binding<HistoryState?>?

    private struct Key: Hashable {
        let revision: Int
        let params: Params?
    }

    func body(content: Content) -> some View {
        content.task(id: Key(revision: store.revision, params: params)) {
            guard let params else {
                value = nil
                return
            }
            let read: Read<Value>? = await store.read(name, params)
            value = read?.value
            history?.wrappedValue = read?.history
        }
    }
}

extension View {
    func loading<Value: Decodable & Sendable>(
        _ value: Binding<Value?>, history: Binding<HistoryState?>? = nil, from name: String,
        with params: (some Encodable & Sendable & Hashable)? = NoParams()
    ) -> some View {
        modifier(ViewLoader(name: name, params: params, value: value, history: history))
    }
}
