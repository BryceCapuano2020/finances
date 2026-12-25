public struct SyncStatusView: Codable, Sendable, Equatable {
    public var text: String
    public var detail: String
    public var alert: Bool
    public var notes: [String]
}

public struct SyncStatusParams: Encodable, Sendable, Hashable {
    public var demo: Bool
    public var items: String?
    public var syncs: String?
    public var nowMs: Int?

    public init(demo: Bool, items: String? = nil, syncs: String? = nil, nowMs: Int? = nil) {
        self.demo = demo
        self.items = items
        self.syncs = syncs
        self.nowMs = nowMs
    }
}

public struct DisplayView: Codable, Sendable, Equatable {
    public struct Row: Codable, Sendable, Equatable, Identifiable {
        public var key: String
        public var label: String
        public var on: Bool
        public var enabled: Bool
        public var note: String?
        public var id: String { key }
    }

    public struct Section: Codable, Sendable, Equatable {
        public var title: String
        public var rows: [Row]
        public var accent: Accent?
    }

    public struct Accent: Codable, Sendable, Equatable {
        public struct Option: Codable, Sendable, Equatable {
            public var value: String
            public var label: String
            public var swatch: AccentColors
            public var selected: Bool
        }

        public var key: String
        public var label: String
        public var options: [Option]
    }

    public var sections: [Section]
}

public struct AccentColors: Codable, Sendable, Hashable {
    public var light: String
    public var dark: String
}

public struct AgentsView: Codable, Sendable, Equatable {
    public struct Row: Codable, Sendable, Equatable, Identifiable {
        public var id: String
        public var name: String
        public var write: Bool
        public var access: String
        public var lastUsed: String
        public var connected: String
        public var cap: String
        public var used: String
        public var fraction: Double
        public var hot: Bool
        public var paused: Bool
    }

    public var rows: [Row]
    public var notes: [String]
}

public struct AgentsParams: Encodable, Sendable, Hashable {
    public var demo: Bool
    public var body: String?
    public var nowMs: Int?
    public var caps: [String: Int]

    public init(demo: Bool, body: String?, nowMs: Int? = nil, caps: [String: Int] = [:]) {
        self.demo = demo
        self.body = body
        self.nowMs = nowMs
        self.caps = caps
    }
}

public struct AgentCapView: Codable, Sendable, Equatable {
    public var cap: Int?
    public var problem: String?
}

public struct AgentCapParams: Encodable, Sendable, Hashable {
    public var text: String

    public init(_ text: String) {
        self.text = text
    }
}
