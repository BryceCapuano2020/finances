import Foundation

private struct UndoReply: Decodable {
    struct Row: Decodable {
        let label: String?
        let entityId: String
    }

    let skipped: [Row]?
}

extension AppStore {
    static func skippedNote(_ replies: [String]) -> String? {
        let rows = replies.flatMap { (try? JSONDecoder().decode(UndoReply.self, from: Data($0.utf8)))?.skipped ?? [] }
        var names: [String] = []
        for name in rows.map({ $0.label ?? $0.entityId }) where !names.contains(name) { names.append(name) }
        return names.isEmpty ? nil : "Skipped \(names.joined(separator: ", ")), changed since"
    }
}
