import FinancesKit
import SwiftUI

struct UndoToast: View {
    @Environment(AppStore.self) private var store
    static let shownFor = Duration.seconds(5)

    var body: some View {
        if let undo = store.undoable {
            HStack {
                Text(undo.label)
                Spacer()
                Button("Undo") { Task { try? await store.undo() } }
                    .fontWeight(.semibold)
            }
            .padding()
            .background(.regularMaterial, in: RoundedRectangle(cornerRadius: 14))
            .padding(.horizontal)
            .padding(.bottom, 64)
            .transition(.move(edge: .bottom).combined(with: .opacity))
            .task(id: undo.token) {
                try? await Task.sleep(for: Self.shownFor)
                guard !Task.isCancelled else { return }
                store.dismissUndo()
            }
        }
    }
}
