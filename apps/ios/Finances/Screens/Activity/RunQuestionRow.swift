import FinancesKit
import SwiftUI

struct RunQuestionRow: View {
    let question: RunUndoView
    let busy: Bool
    let cancel: () -> Void
    let confirm: () -> Void
    @Environment(AppStore.self) private var store

    var body: some View {
        if let asking = question.asking {
            VStack(alignment: .leading, spacing: 8) {
                Text(asking)
                    .font(.subheadline.weight(.semibold))
                    .onAppear { AccessibilityNotification.Announcement(asking).post() }
                HStack(spacing: 24) {
                    Spacer(minLength: 0)
                    Button("Cancel", action: cancel)
                    Button("Confirm undo", role: .destructive, action: confirm)
                        .fontWeight(.semibold)
                }
                .buttonStyle(.borderless)
                .frame(minHeight: 44)
                .disabled(busy)
            }
        } else {
            Text("Undo first")
                .font(.subheadline.weight(.semibold))
            ForEach(Array(question.blockers.enumerated()), id: \.offset) { _, blocker in
                if let target = destination(blocker) {
                    NavigationLink(value: target) { Text(blocker.text) }
                } else {
                    Text(blocker.text)
                }
            }
            if let more = question.more {
                Text(more).foregroundStyle(.secondary)
            }
            Button("Cancel", action: cancel)
                .frame(minHeight: 44)
        }
    }

    private func destination(_ blocker: RunUndoView.Blocker) -> Destination? {
        guard let id = blocker.id else { return nil }
        switch blocker.type {
        case "transaction": return .transaction(id)
        case "rule": return .rule(id)
        case "bill": return .bill(id: id, month: String(store.today.prefix(7)))
        default: return nil
        }
    }
}
