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
        let entities = Set(rows.map(\.entityId))
        var names: [String] = []
        for name in rows.map({ $0.label ?? $0.entityId }) where !names.contains(name) { names.append(name) }
        if entities.count > 2 { return "Not undone for \(entities.count), changed since" }
        return names.isEmpty ? nil : "Skipped \(names.joined(separator: ", ")), changed since"
    }
}
