public struct CashFlowParams: Encodable, Sendable, Hashable {
    public var period: Period
    public var projected = false
    public var compare = false
    public var all = false
    public var open: [String] = []
    public var selected: String?
    public var sort = "newest"
    public var width = 358

    public init(period: Period) {
        self.period = period
    }
}

public enum FlowColor: String, Codable, Sendable {
    case `in`, muted, primary, accent
}

public struct CashFlowView: Codable, Sendable, Equatable {
    public struct Lead: Codable, Sendable, Equatable {
        public var label: String
        public var value: String
        public var tone: ChipTone?
    }

    public struct Node: Codable, Sendable, Equatable, Identifiable {
        public var id: String
        public var name: String
        public var lines: [String]
        public var value: String?
        public var change: String?
        public var tone: String?
        public var color: FlowColor
        public var faded: Bool
        public var hatch: Double
        public var opens: String?
        public var open: Bool
        public var x: Double
        public var y: Double
        public var height: Double
        public var labelWidth: Double
        public var spoken: String
    }

    public struct Link: Codable, Sendable, Equatable, Identifiable {
        public var id: String
        public var color: FlowColor
        public var opacity: Double
        public var x0: Double
        public var y0: Double
        public var x1: Double
        public var y1: Double
        public var width: Double
    }

    public struct Chart: Codable, Sendable, Equatable {
        public var width: Double
        public var height: Double
        public var nodeWidth: Double
        public var nodes: [Node]
        public var links: [Link]
    }

    public struct Row: Codable, Sendable, Equatable, Identifiable {
        public var id: String
        public var name: String
        public var child: Bool
        public var value: String
        public var average: String?
        public var usual: String?
        public var change: String?
        public var fraction: Double
        public var color: FlowColor
        public var opens: String?
        public var open: Bool
    }

    public struct Sort: Codable, Sendable, Equatable {
        public var key: String
        public var label: String
        public var selected: Bool
    }

    public struct Upcoming: Codable, Sendable, Equatable, Identifiable {
        public var id: String
        public var name: String
        public var date: String
        public var amount: String
    }

    public struct Panel: Codable, Sendable, Equatable, Identifiable {
        public var id: String
        public var name: String
        public var categoryId: String?
        public var period: String
        public var figures: [LabeledValue]
        public var count: Int
        public var sorts: [Sort]
        public var rows: [TransactionRowData]
        public var upcoming: [Upcoming]
        public var loading: Bool
        public var failed: String?
    }

    public var label: String
    public var linkMonth: String?
    public var canProject: Bool
    public var projected: Bool
    public var compare: Bool
    public var averageLabel: String
    public var compareLabel: String
    public var lead: Lead
    public var figures: [LabeledValue]
    public var expected: LabeledValue?
    public var empty: String?
    public var allOpen: Bool
    public var chart: Chart
    public var table: [Row]
    public var panel: Panel?
    public var longer: OverviewView.Longer?
}
