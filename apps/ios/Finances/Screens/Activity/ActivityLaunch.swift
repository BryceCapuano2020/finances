import FinancesKit
import Foundation

@MainActor
enum ActivityLaunch {
    private static var taken = false

    static var connection: String? {
        UserDefaults.standard.string(forKey: "activityState") == "filtered" ? "conn1" : nil
    }

    static func take() -> String? {
        guard !taken else { return nil }
        taken = true
        return UserDefaults.standard.string(forKey: "activityState")
    }

    static func action(for state: String, in view: ActivityView) -> ActivityAction? {
        let rows = view.days.flatMap(\.rows)
        return switch state {
        case "skipped": rows.first { $0.kind == .session }?.undo
        case "paused": rows.first { $0.kind == .run && $0.undo != nil }?.undo
        case "undone": rows.first { $0.kind == .batch && $0.undo != nil }?.undo
        default: nil
        }
    }

    static func opened(in view: ActivityView) -> Set<String> {
        let rows = view.days.flatMap(\.rows)
        let batch = rows.first { !$0.details.isEmpty && $0.kind == .batch }
        let long = rows.first { $0.more != nil }
        let group = rows.first { $0.kind == .group }
        return Set([batch, long, group].compactMap { $0?.id })
    }
}
