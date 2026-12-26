public struct ActivityView: Codable, Sendable, Equatable {
    public var filter: ActivityFilter?
    public var empty: String?
    public var paused: [ActivityPaused]
    public var days: [ActivityDay]
    public var next: String?
    public var oldest: String?
    public var ids: [String]
}

public struct ActivityFilter: Codable, Sendable, Equatable {
    public var name: String
}

public struct ActivityPaused: Codable, Sendable, Equatable, Identifiable {
    public var id: String
    public var name: String
    public var state: String
    public var time: String?
    public var resume: ActivityAction
}

public struct ActivityDay: Codable, Sendable, Equatable, Identifiable {
    public var id: String
    public var title: String
    public var rows: [ActivityRow]
}

public struct ActivityActor: Codable, Sendable, Equatable {
    public enum Kind: String, Codable, Sendable {
        case user, rule, agent, sync
    }

    public var kind: Kind
    public var name: String
}

public struct ActivityRow: Codable, Sendable, Equatable, Identifiable {
    public enum Kind: String, Codable, Sendable {
        case batch, group, session, run
    }

    public var id: String
    public var kind: Kind
    public var time: String
    public var actor: ActivityActor
    public var title: String
    public var field: String?
    public var from: String?
    public var to: String?
    public var pills: [String]
    public var amount: Amount?
    public var total: String?
    public var count: String?
    public var chip: String?
    public var runName: String?
    public var undone: String?
    public var skipped: String?
    public var undo: ActivityAction?
    public var redo: ActivityAction?
    public var details: [ActivityDetail]
    public var more: String?
    public var preview: Int?
    public var rows: [ActivityRow]
}

public struct ActivityDetail: Codable, Sendable, Equatable {
    public var key: String
    public var title: String
    public var date: String
    public var field: String
    public var before: String
    public var after: String
    public var amount: Amount?
}

public struct ActivityAction: Codable, Sendable, Equatable {
    public var label: String
    public var spoken: String
    public var path: String
    public var body: String?
    public var op: ActivityOp
    public var ask: String?
}

public struct ActivityOp: Codable, Sendable, Hashable {
    public var kind: String
    public var id: String
    public var ids: [String]?
    public var itemId: String?
    public var done: String
    public var key: String?
}

public struct ActivityResultView: Codable, Sendable, Equatable {
    public var ok: Bool
    public var toast: String?
    public var skipped: Int
}
