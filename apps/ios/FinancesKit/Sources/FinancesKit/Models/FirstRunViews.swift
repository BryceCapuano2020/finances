public struct FirstRunView: Codable, Sendable, Equatable {
    public struct Bank: Codable, Sendable, Equatable {
        public var name: String
        public var status: ConnectionStatus
    }

    public var state: String?
    public var about: [String: String]
    public var add: String
    public var connections: String
    public var bank: Bank?
    public var moving: Bool
}

public struct FirstRunParams: Encodable, Sendable, Hashable {
    public var preview: String?
    public var items: String?
    public var now: String?

    public init(preview: String? = nil, items: String? = nil, now: String? = nil) {
        self.preview = preview
        self.items = items
        self.now = now
    }
}
