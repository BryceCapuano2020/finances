import FinancesKit
import SwiftUI

struct UndoToast: View {
    @Environment(AppStore.self) private var store
    var lift: CGFloat = 64
    static let shownFor = Duration.seconds(10)

    var body: some View {
        ZStack {
            if let undo = store.undoable {
                HStack(spacing: 12) {
                    Text(undo.label)
                        .font(.subheadline)
                        .lineLimit(2)
                    Spacer(minLength: 0)
                    Button("Undo") { Task { try? await store.undo() } }
                        .font(.subheadline.weight(.semibold))
                        .frame(minWidth: 44, minHeight: 44)
                }
                .padding(.leading, 16)
                .padding(.trailing, 8)
                .padding(.vertical, 4)
                .background(.regularMaterial, in: RoundedRectangle(cornerRadius: 16))
                .shadow(color: .black.opacity(0.12), radius: 10, y: 4)
                .padding(.horizontal)
                .padding(.bottom, lift)
                .transition(.move(edge: .bottom).combined(with: .opacity))
                .task(id: undo.token) {
                    try? await Task.sleep(for: Self.shownFor)
                    guard !Task.isCancelled else { return }
                    store.dismissUndo()
                }
            }
        }
        .animation(.snappy, value: store.undoable)
    }
}
