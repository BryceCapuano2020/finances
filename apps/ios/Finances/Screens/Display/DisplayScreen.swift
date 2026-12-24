import FinancesKit
import SwiftUI

struct DisplayScreen: View {
    @Environment(AppStore.self) private var store
    @State private var view: DisplayView?
    @State private var error: String?

    var body: some View {
        ScreenList {
            Section("Money") {
                ForEach(view?.rows ?? []) { row in
                    Toggle(row.label, isOn: Binding(get: { row.on }, set: { set(row.key, $0) }))
                        .frame(minHeight: 36)
                }
                if let error { ErrorLine(text: error) }
            }
        }
        .navigationTitle("Display")
        .navigationBarTitleDisplayMode(.inline)
        .loading($view, from: "display")
    }

    private func set(_ key: String, _ on: Bool) {
        error = nil
        Task {
            do {
                try await store.setDisplay(key, on)
            } catch {
                self.error = "Not saved"
            }
        }
    }
}
