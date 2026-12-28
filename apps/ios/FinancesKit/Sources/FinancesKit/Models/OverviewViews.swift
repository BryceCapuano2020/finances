public struct OverviewView: Codable, Sendable, Equatable {
    public struct PeriodBarView: Codable, Sendable, Equatable {
        public struct Kind: Codable, Sendable, Equatable {
            public var kind: PeriodKind
            public var label: String
            public var param: String
            public var selected: Bool
        }

        public var kind: PeriodKind
        public var label: String
        public var param: String
        public var previous: String?
        public var next: String?
        public var kinds: [Kind]
    }

    public struct Headline: Codable, Sendable, Equatable {
        public struct Flexible: Codable, Sendable, Equatable {
            public var usedFraction: Double
            public var monthFraction: Double?
            public var tone: ChipTone
            public var leftLabel: String?
            public var daysLabel: String?

            public init(usedFraction: Double, monthFraction: Double?, tone: ChipTone, leftLabel: String?, daysLabel: String?) {
                self.usedFraction = usedFraction
                self.monthFraction = monthFraction
                self.tone = tone
                self.leftLabel = leftLabel
                self.daysLabel = daysLabel
            }
        }

        public var label: String
        public var value: String
        public var tone: ChipTone?
        public var of: String?
        public var flexible: Flexible?
    }

    public struct Longer: Codable, Sendable, Equatable {
        public var from: String
    }

    public struct Bills: Codable, Sendable, Equatable {
        public var label: String
        public var value: String
    }

    public struct Review: Codable, Sendable, Equatable {
        public var count: Int
        public var label: String
    }

    public struct Customize: Codable, Sendable, Equatable {
        public struct Chart: Codable, Sendable, Equatable {
            public var value: String
            public var label: String
            public var selected: Bool
        }

        public struct Compare: Codable, Sendable, Equatable {
            public var value: String
            public var label: String
            public var selected: Bool
            public var available: Bool
        }

        public var charts: [Chart]
        public var compare: [Compare]
    }

    public struct Chart: Codable, Sendable, Equatable {
        public struct Tick: Codable, Sendable, Equatable {
            public var cents: Int
            public var label: String
        }

        public struct XTick: Codable, Sendable, Equatable {
            public var index: Int
            public var label: String
        }

        public struct End: Codable, Sendable, Equatable {
            public enum On: String, Codable, Sendable {
                case reference, projection, spent, plan
            }

            public var on: On
            public var name: String
            public var cents: Int
            public var value: String
        }

        public struct Point: Codable, Sendable, Equatable {
            public struct Headline: Codable, Sendable, Equatable {
                public var label: String
                public var value: String
                public var tone: ChipTone?
            }

            public var index: Int
            public var headline: Headline
            public var date: String
            public var rows: [LabeledValue]
        }

        public struct Shade: Codable, Sendable, Equatable {
            public struct Corner: Codable, Sendable, Equatable {
                public var index: Double
                public var cents: Double
            }

            public var under: Bool
            public var points: [Corner]
        }

        public var label: String
        public var spoken: String?
        public var mode: String
        public var waiting: Bool
        public var note: String?
        public var versus: String
        public var referenceName: String
        public var current: [Int]
        public var reference: [Int]
        public var shade: [Shade]
        public var projection: [Int]?
        public var line: [Int]
        public var projected: [Int]?
        public var low: Double
        public var high: Double
        public var xTicks: [XTick]
        public var planCents: Int?
        public var first: Int
        public var partial: Bool
        public var yTicks: [Tick]
        public var ends: [End]
        public var points: [Point]
    }

    public struct Breakdown: Codable, Sendable, Equatable {
        public struct Item: Codable, Sendable, Equatable {
            public var id: String
            public var title: String
            public var memo: String?
            public var venmo: Bool
            public var amount: Amount
        }

        public struct Inside: Codable, Sendable, Equatable {
            public var categoryId: String?
            public var name: String
            public var icon: String
            public var fill: Double
            public var amount: Amount
            public var rows: [Item]
        }

        public struct Slice: Codable, Sendable, Equatable {
            public var categoryId: String?
            public var name: String
            public var icon: String
            public var fill: Double
            public var amount: Amount
            public var tint: Int
            public var rows: [Item]
            public var inside: [Inside]
        }

        public var total: String
        public var rows: [Slice]
    }

    public struct DayRows: Codable, Sendable, Equatable {
        public var date: String
        public var title: String
        public var rows: [TransactionRowData]
    }

    public struct Calendar: Codable, Sendable, Equatable {
        public struct Grid: Codable, Sendable, Equatable {
            public struct Day: Codable, Sendable, Equatable {
                public var date: String
                public var number: Int
                public var label: String
                public var amount: Amount?
                public var due: String?
                public var billIcons: [String]
                public var transfers: Bool
                public var shade: Int
                public var today: Bool
                public var future: Bool
                public var selected: Bool
            }

            public var weekdays: [String]
            public var leading: Int
            public var days: [Day]
        }

        public struct DayList: Codable, Sendable, Equatable {
            public struct NotSpending: Codable, Sendable, Equatable {
                public struct Bill: Codable, Sendable, Equatable {
                    public var billId: String
                    public var month: String
                    public var name: String
                    public var tag: String
                    public var amount: String
                    public var icon: String
                }

                public struct Transfers: Codable, Sendable, Equatable {
                    public var label: String
                    public var count: Int
                    public var total: String
                    public var rows: [TransactionRowData]
                }

                public var label: String
                public var rows: [TransactionRowData]
                public var bills: [Bill]
                public var transfers: Transfers?
            }

            public var date: String
            public var title: String
            public var total: String?
            public var empty: String?
            public var rows: [TransactionRowData]
            public var notSpending: NotSpending?
        }

        public var grid: Grid
        public var recent: [DayRows]
        public var days: [DayList]
    }

    public struct Year: Codable, Sendable, Equatable {
        public struct Bar: Codable, Sendable, Equatable {
            public var key: String
            public var label: String
            public var long: String
            public var short: String
            public var cents: Int
            public var height: Double
            public var outline: Double
            public var over: Bool
            public var off: Bool
        }

        public struct Change: Codable, Sendable, Equatable {
            public var name: String
            public var value: String
            public var moneyIn: Bool
            public var arrow: String
            public var chip: String
            public var said: String
        }

        public var title: String
        public var figures: [LabeledValue]
        public var avgCents: Int
        public var avgAt: Double?
        public var current: String?
        public var selected: String?
        public var bars: [Bar]
        public var changesAgainst: String
        public var changes: [Change]
    }

    public var period: PeriodBarView
    public var linkMonth: String?
    public var longer: Longer?
    public var upcoming: String?
    public var headline: Headline
    public var bills: Bills?
    public var review: Review
    public var customize: Customize
    public var chart: Chart
    public var breakdown: Breakdown?
    public var calendar: Calendar?
    public var year: Year
}

public struct OverviewParams: Encodable, Sendable, Hashable {
    public var period: Period
    public var day: String?

    public init(period: Period, day: String? = nil) {
        self.period = period
        self.day = day
    }
}

public struct PreferencePatch: Encodable, Sendable, Equatable {
    public var spendingChart: String?
    public var compareTo: String?

    public init(spendingChart: String? = nil, compareTo: String? = nil) {
        self.spendingChart = spendingChart
        self.compareTo = compareTo
    }
}
