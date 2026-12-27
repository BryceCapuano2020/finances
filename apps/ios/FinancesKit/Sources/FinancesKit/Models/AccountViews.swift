public struct SideRead: Codable, Sendable, Hashable {
    public var key: String
    public var path: String
    public var file: String
}

public struct AccountAge: Codable, Sendable, Equatable {
    public var figure: String
    public var stale: Bool
    public var label: String
}

public struct WealthRow: Codable, Sendable, Equatable, Identifiable {
    public var id: String
    public var name: String
    public var institution: String
    public var initials: String
    public var logo: String?
    public var venmo: Bool
    public var statement: String?
    public var age: AccountAge
    public var spark: [Int?]
    public var sparkLabel: String?
    public var balance: String
    public var hidden: Bool
    public var notListed: Bool
}

public struct WealthView: Codable, Sendable, Equatable {
    public struct NetWorth: Codable, Sendable, Equatable {
        public struct Change: Codable, Sendable, Equatable {
            public var text: String
            public var tone: ChipTone?
            public var label: String
        }

        public var value: String
        public var change: Change?
        public var since: String?
        public var leftOut: String?
        public var empty: Bool
    }

    public struct Range: Codable, Sendable, Equatable {
        public var value: String
        public var selected: Bool
    }

    public struct Backfill: Codable, Sendable, Equatable {
        public var on: Bool
    }

    public struct Chart: Codable, Sendable, Equatable {
        public struct Column: Codable, Sendable, Equatable {
            public var key: String
            public var name: String
            public var value: String?
        }

        public struct Day: Codable, Sendable, Equatable {
            public var date: String
            public var values: [String?]
            public var short: [String?]
        }

        public struct Band: Codable, Sendable, Equatable {
            public var key: String
            public var from: [Double]
            public var to: [Double]
        }

        public struct Tick: Codable, Sendable, Equatable {
            public var position: Double
            public var label: String
        }

        public struct DateTick: Codable, Sendable, Equatable {
            public var index: Int
            public var label: String
        }

        public var label: String
        public var spoken: String
        public var columns: [Column]
        public var days: [Day]
        public var net: [Double]
        public var bandsFrom: Int
        public var bands: [Band]
        public var unsplit: Int
        public var zero: Double
        public var yTicks: [Tick]
        public var xTicks: [DateTick]
    }

    public struct Table: Codable, Sendable, Equatable {
        public struct Row: Codable, Sendable, Equatable {
            public var date: String
            public var year: String?
            public var values: [String]
        }

        public var columns: [String]
        public var rows: [Row]
    }

    public struct Stale: Codable, Sendable, Equatable {
        public var label: String
        public var names: String
    }

    public struct Investments: Codable, Sendable, Equatable {
        public struct Tile: Codable, Sendable, Equatable {
            public var label: String
            public var value: String
            public var sub: String?
            public var arrow: String?
        }

        public struct Chart: Codable, Sendable, Equatable {
            public struct Point: Codable, Sendable, Equatable {
                public var day: Int
                public var cents: Int
            }

            public struct Tip: Codable, Sendable, Equatable {
                public var date: String
                public var value: String
                public var reference: String?
                public var short: String
                public var shortReference: String?
            }

            public struct ValueTick: Codable, Sendable, Equatable {
                public var cents: Double
                public var label: String
            }

            public struct DayTick: Codable, Sendable, Equatable {
                public var day: Int
                public var label: String
            }

            public var label: String
            public var spoken: String
            public var points: [Point]
            public var reference: [Point]
            public var legend: [String]
            public var tips: [Tip]
            public var low: Double
            public var high: Double
            public var yTicks: [ValueTick]
            public var xTicks: [DayTick]
        }

        public struct Row: Codable, Sendable, Equatable {
            public var id: String
            public var name: String
            public var since: String?
            public var value: String
            public var marketArrow: String?
            public var marketChange: String
            public var `return`: String
        }

        public var since: String?
        public var ranges: [Range]
        public var error: String?
        public var byAccount: [Row]
        public var tiles: [Tile]
        public var chart: Chart?
    }

    public struct Hidden: Codable, Sendable, Equatable {
        public var count: Int
        public var shown: Bool
    }

    public struct Group: Codable, Sendable, Equatable {
        public var key: String
        public var title: String
        public var rows: [WealthRow]
        public var total: String?
    }

    public var reads: [SideRead]
    public var netWorth: NetWorth
    public var ranges: [Range]
    public var backfill: Backfill?
    public var chart: Chart?
    public var table: Table?
    public var stale: Stale?
    public var investments: Investments?
    public var hidden: Hidden?
    public var groups: [Group]
    public var maxName: Int
}

public struct LabelledFigure: Codable, Sendable, Equatable {
    public var label: String
    public var value: String
    public var arrow: String?
}

public struct AccountCloseView: Codable, Sendable, Equatable {
    public struct Closing: Codable, Sendable, Equatable {
        public var figures: [ObjectFigure]
        public var confirm: String
    }

    public var closing: Closing?

    public func isOver(whileSending: Bool) -> Bool {
        closing == nil && !whileSending
    }
}

public struct AccountPageView: Codable, Sendable, Equatable {
    public struct Returns: Codable, Sendable, Equatable {
        public var dates: String?
        public var ranges: [WealthView.Range]
        public var figures: [LabelledFigure]
    }

    public struct Holding: Codable, Sendable, Equatable {
        public var chip: LabelledFigure?
        public var figures: [LabelledFigure]
        public var symbol: String
        public var shares: String?
        public var cost: String?
        public var gainArrow: String?
        public var gain: String?
        public var gainRatio: String?
        public var value: String
        public var portion: String
    }

    public struct Day: Codable, Sendable, Equatable {
        public var key: String
        public var title: String
        public var total: Amount?
        public var rows: [TransactionRowData]
    }

    public struct Change: Codable, Sendable, Equatable, Identifiable {
        public var id: String
        public var date: String
        public var what: String
        public var field: String?
        public var from: String?
        public var to: String
        public var actor: String
        public var undone: Bool
        public var canUndo: Bool
    }

    public struct Page: Codable, Sendable, Equatable {
        public var id: String
        public var name: String
        public var institution: String
        public var initials: String
        public var logo: String?
        public var venmo: Bool
        public var statement: String?
        public var balance: String
        public var balanceLabel: String
        public var closed: String?
        public var closable: Bool
        public var type: String
        public var age: AccountAge
        public var spark: [Int?]
        public var sparkLabel: String?
        public var holdingsNote: String?
        public var holdings: [Holding]
        public var returns: Returns?
        public var days: [Day]
        public var accountIds: [String]
        public var history: [Change]?
        public var userName: String?
        public var maxName: Int
    }

    public var reads: [SideRead]
    public var movedTo: String?
    public var account: Page?
}

public struct WealthParams: Encodable, Sendable, Hashable {
    public var range: String
    public var investmentRange: String
    public var showHidden: Bool
    public var demo: Bool
    public var nowMs = 0
    public var data: [String: String] = [:]
    public var stamp = 0

    public init(range: String, investmentRange: String, showHidden: Bool, demo: Bool) {
        self.range = range
        self.investmentRange = investmentRange
        self.showHidden = showHidden
        self.demo = demo
    }
}

public struct AccountParams: Encodable, Sendable, Hashable {
    public var id: String
    public var all: Bool
    public var returnsRange: String
    public var demo: Bool
    public var nowMs = 0
    public var data: [String: String] = [:]
    public var stamp = 0

    public init(id: String, all: Bool = false, returnsRange: String = "1Y", demo: Bool) {
        self.returnsRange = returnsRange
        self.id = id
        self.all = all
        self.demo = demo
    }
}

extension WealthView.NetWorth.Change {
    public var amount: Amount { Amount(text: text, tone: tone) }
}
