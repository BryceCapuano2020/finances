import FinancesKit
import SwiftUI

private struct ReadsLonger: ViewModifier {
    @Environment(AppStore.self) private var store
    let longer: OverviewView.Longer?

    private struct Key: Hashable {
        let revision: Int
        let from: String?
    }

    func body(content: Content) -> some View {
        content.task(id: Key(revision: store.revision, from: longer?.from)) {
            guard let from = longer?.from else { return }
            Task { await store.loadLonger(from: from) }
        }
    }
}

extension View {
    func readsLonger(_ longer: OverviewView.Longer?) -> some View {
        modifier(ReadsLonger(longer: longer))
    }
}
