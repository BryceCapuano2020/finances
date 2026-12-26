import FinancesKit
import SwiftUI

struct UndoToast: View {
    @Environment(AppStore.self) private var store
    var lift: CGFloat = 64
    static let shownFor = Duration.seconds(10)

    var body: some View {
        ZStack {
            if let notice = store.notice {
                Text(notice)
                    .font(.subheadline)
                    .frame(maxWidth: .infinity, minHeight: 44, alignment: .leading)
                    .padding(.horizontal, 16)
                    .padding(.vertical, 4)
                    .background(.regularMaterial, in: RoundedRectangle(cornerRadius: 16))
                    .shadow(color: .black.opacity(0.12), radius: 10, y: 4)
                    .padding(.horizontal)
                    .padding(.bottom, lift)
                    .transition(.move(edge: .bottom).combined(with: .opacity))
                    .task(id: notice) {
                        try? await Task.sleep(for: Self.shownFor)
                        guard !Task.isCancelled else { return }
                        store.dismissNotice(notice)
                    }
            } else if let undo = store.undoable {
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
                    store.dismissUndo(token: undo.token)
                }
            }
        }
        .animation(.snappy, value: store.undoable)
        .animation(.snappy, value: store.notice)
    }
}
