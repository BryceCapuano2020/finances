public struct ConnectionStatus: Codable, Sendable, Equatable {
    public var label: String
    public var tone: String

    public init(label: String, tone: String) {
        self.label = label
        self.tone = tone
    }
}

public struct ConnectionAccount: Codable, Sendable, Equatable, Identifiable {
    public var id: String
    public var name: String
    public var mask: String?
    public var type: String
    public var byStatement: Bool
    public var notListed: Bool
    public var closeName: String
}

public struct BankConnection: Codable, Sendable, Equatable, Identifiable {
    public var id: String
    public var name: String
    public var kind: String
    public var status: ConnectionStatus
    public var newAccounts: Bool
    public var meta: LabeledValue
    public var fraction: Double?
    public var count: String
    public var actions: [String]
    public var canAdd: Bool
    public var accounts: [ConnectionAccount]
}

public struct SourceConnection: Codable, Sendable, Equatable, Identifiable {
    public var id: String
    public var name: String
    public var fed: String
    public var status: ConnectionStatus
    public var imported: String?
    public var error: String?
    public var accounts: [ConnectionAccount]
}

public struct ConnectionsView: Codable, Sendable, Equatable {
    public struct Duplicates: Codable, Sendable, Equatable {
        public var count: LabeledValue
        public var total: LabeledValue?
    }

    public var state: String
    public var banks: [BankConnection]
    public var duplicates: Duplicates?
    public var sources: [SourceConnection]
    public var notes: [String]
    public var canRefresh: Bool
}

public struct ConnectionsParams: Encodable, Sendable, Hashable {
    public var demo: Bool
    public var now: String
    public var items: String?
    public var syncs: String?
    public var duplicates: String?
    public var failed: Bool

    public init(demo: Bool, now: String, items: String?, syncs: String?, duplicates: String?, failed: Bool) {
        self.demo = demo
        self.now = now
        self.items = items
        self.syncs = syncs
        self.duplicates = duplicates
        self.failed = failed
    }
}

public struct DuplicatesView: Codable, Sendable, Equatable {
    public struct Side: Codable, Sendable, Equatable {
        public var label: String?
        public var title: String
        public var date: String
    }

    public struct Row: Codable, Sendable, Equatable, Identifiable {
        public var id: String
        public var checked: Bool
        public var amount: Amount
        public var keep: Side
        public var remove: Side?
        public var byHand: Bool
        public var carries: [String]
    }

    public struct Group: Codable, Sendable, Equatable, Identifiable {
        public var id: String
        public var name: String
        public var checked: Bool
        public var rows: [Row]
    }

    public var state: String
    public var selected: String
    public var total: String
    public var merge: String
    public var refs: String
    public var sure: [Group]
    public var tied: [Group]
}

public struct DuplicatesParams: Encodable, Sendable, Hashable {
    public var demo: Bool
    public var duplicates: String?
    public var failed: Bool
    public var choices: [String: Bool]

    public init(demo: Bool, duplicates: String?, failed: Bool, choices: [String: Bool]) {
        self.demo = demo
        self.duplicates = duplicates
        self.failed = failed
        self.choices = choices
    }
}

public struct LinkReviewView: Codable, Sendable, Equatable {
    public struct Progress: Codable, Sendable, Equatable {
        public var fraction: Double
        public var error: String?
    }

    public struct Option: Codable, Sendable, Equatable {
        public var label: String
        public var value: String?
        public var selected: Bool
    }

    public struct Line: Codable, Sendable, Equatable, Identifiable {
        public var id: String
        public var date: String
        public var name: String
        public var amount: Amount
    }

    public struct Side: Codable, Sendable, Equatable {
        public var name: String
        public var amount: Amount
    }

    public struct Likely: Codable, Sendable, Equatable, Identifiable {
        public var id: String
        public var checked: Bool
        public var date: String
        public var ledger: Side?
        public var bank: Side?
    }

    public struct Account: Codable, Sendable, Equatable, Identifiable {
        public var id: String
        public var name: String
        public var mask: String?
        public var type: String
        public var tag: ConnectionStatus
        public var options: [Option]
        public var figures: [LabeledValue]
        public var balance: ConnectionStatus?
        public var hasRows: Bool
        public var likely: [Likely]
        public var onlyIngot: [Line]
        public var onlyBank: [Line]
    }

    public var name: String
    public var held: Bool
    public var state: String
    public var notes: [String]
    public var bankError: String?
    public var progress: Progress?
    public var accounts: [Account]
    public var footer: Footer
    public var ready: Bool
    public var body: String

    public struct Footer: Codable, Sendable, Equatable {
        public var text: String
        public var tone: String
    }
}

public struct LinkReviewParams: Encodable, Sendable, Hashable {
    public var demo: Bool
    public var itemId: String
    public var items: String?
    public var preview: String?
    public var link: String?
    public var failed: Bool
    public var picks: [String: String?]
    public var unchecked: [String]

    public init(
        demo: Bool, itemId: String, items: String?, preview: String?, link: String?, failed: Bool,
        picks: [String: String?], unchecked: [String]
    ) {
        self.demo = demo
        self.itemId = itemId
        self.items = items
        self.preview = preview
        self.link = link
        self.failed = failed
        self.picks = picks
        self.unchecked = unchecked
    }
}

public struct LinkState: Decodable, Sendable, Equatable {
    public var status: String?
    public var error: String?
}
