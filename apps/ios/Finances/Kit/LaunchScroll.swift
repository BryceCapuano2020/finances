import SwiftUI

extension View {
    func launchScroll(_ proxy: ScrollViewProxy, to target: Binding<String?>, ready: Bool) -> some View {
        task(id: ready) {
            guard ready, let id = target.wrappedValue else { return }
            try? await Task.sleep(for: .seconds(1))
            guard !Task.isCancelled else { return }
            target.wrappedValue = nil
            proxy.scrollTo(id, anchor: .top)
        }
    }
}
