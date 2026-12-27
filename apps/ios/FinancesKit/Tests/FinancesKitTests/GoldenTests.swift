import Foundation
import Testing
@testable import FinancesKit

enum Golden {
    static let repo = URL(fileURLWithPath: #filePath)
        .deletingLastPathComponent().deletingLastPathComponent().deletingLastPathComponent()
        .deletingLastPathComponent().deletingLastPathComponent().deletingLastPathComponent()
    static let folder = repo.appending(path: "packages/bridge/golden")
    static let bundle = repo.appending(path: "packages/bridge/dist/shared.js")

    static var ready: Bool {
        FileManager.default.fileExists(atPath: folder.path) && FileManager.default.fileExists(atPath: bundle.path)
    }

    static var views: [String] {
        let names = (try? FileManager.default.contentsOfDirectory(atPath: folder.appending(path: "view").path)) ?? []
        return names.filter { $0.hasSuffix(".json") }.map { String($0.dropLast(5)) }.sorted()
    }

    static func withoutNulls(_ value: Any) -> Any {
        if let object = value as? [String: Any] {
            return object.filter { !($0.value is NSNull) }.mapValues(withoutNulls)
        }
        return (value as? [Any])?.map(withoutNulls) ?? value
    }
}

private struct NoParams: Encodable, Sendable {}

private struct AnyParams: Encodable, Sendable {
    let values: [String: Value]

    enum Value: Codable, Sendable {
        case text(String)
        case number(Int)
        case flag(Bool)
        case period(Period)
        case query(TransactionsQuery)
        case draft(CategoryDraft)

        init(from decoder: Decoder) throws {
            let container = try decoder.singleValueContainer()
            if let text = try? container.decode(String.self) {
                self = .text(text)
            } else if let flag = try? container.decode(Bool.self) {
                self = .flag(flag)
            } else if let draft = try? container.decode(CategoryDraft.self) {
                self = .draft(draft)
            } else if let number = try? container.decode(Int.self) {
                self = .number(number)
            } else if let period = try? container.decode(Period.self) {
                self = .period(period)
            } else {
                self = .query(try container.decode(TransactionsQuery.self))
            }
        }

        func encode(to encoder: Encoder) throws {
            var container = encoder.singleValueContainer()
            switch self {
            case .text(let text): try container.encode(text)
            case .number(let number): try container.encode(number)
            case .flag(let flag): try container.encode(flag)
            case .period(let period): try container.encode(period)
            case .query(let query): try container.encode(query)
            case .draft(let draft): try container.encode(draft)
            }
        }
    }

    func encode(to encoder: Encoder) throws {
        try values.encode(to: encoder)
    }
}

struct GoldenTests {
    static let types: [String: any (Codable & Sendable).Type] = [
        "accent": AccentColors.self, "agentCap": AgentCapView.self, "agents": AgentsView.self, "display": DisplayView.self,
        "syncStatus": SyncStatusView.self,
        "activity": ActivityView.self, "activityResult": ActivityResultView.self, "runUndo": RunUndoView.self,
        "categories": CategoryListView.self, "categoryEditor": CategoryEditorView.self,
        "account": AccountPageView.self, "accountClose": AccountCloseView.self, "accounts": AccountsView.self, "budget": BudgetView.self,
        "bill": BillPageView.self, "budgetSuggest": BudgetSuggestView.self, "schedule": ScheduleView.self,
        "scheduleDraft": ScheduleForm.self,
        "cashFlow": CashFlowView.self, "categoryDraft": CategoryCheck.self, "categoryPage": CategoryPageView.self,
        "merchantPage": MerchantPageView.self, "personPage": PersonPageView.self, "objectHistory": ObjectHistoryView.self, "firstRow": FirstRowView.self,
        "firstRun": FirstRunView.self,
        "overview": OverviewView.self, "periodLimits": PeriodLimits.self, "review": ReviewView.self,
        "reviewCount": ReviewCountView.self, "categoryChoices": CategoryChoicesView.self,
        "tagChoices": TagChoicesView.self,
        "addEntry": AddEntryView.self,
        "amount": AmountView.self,
        "connections": ConnectionsView.self, "duplicates": DuplicatesView.self, "linkReview": LinkReviewView.self,
        "savedFilters": SavedFiltersView.self,
        "splitDraft": SplitDraftView.self,
        "ruleEditor": RuleEditorView.self, "ruleList": RuleListView.self, "rulePage": RulePageView.self, "transaction": TransactionPageView.self,
        "transactions": TransactionsView.self, "transactionPicks": TransactionPicksView.self,
        "wealth": WealthView.self,
    ]

    @Test(.enabled(if: Golden.ready, "packages/bridge golden files and bundle are not built yet"))
    func hasATypeForEveryView() {
        #expect(Golden.views == Self.types.keys.sorted())
    }

    @Test(.enabled(if: Golden.ready, "packages/bridge golden files and bundle are not built yet"))
    func theQueryTypeHasEveryKeyTheAppApplies() throws {
        let file = Golden.folder.appending(path: "query-keys.json")
        let applied = try JSONDecoder().decode([String].self, from: Data(contentsOf: file))
        let held = Mirror(reflecting: TransactionsQuery()).children.compactMap(\.label)
        #expect(held.sorted() == applied.sorted())
    }

    @Test(.enabled(if: Golden.ready, "packages/bridge golden files and bundle are not built yet"), arguments: Golden.views)
    func decodesTheViewWithNothingLost(name: String) async throws {
        let file = Golden.folder.appending(path: "view/\(name).json")
        let pair = try #require(try JSONSerialization.jsonObject(with: Data(contentsOf: file)) as? [String: Any])
        let params = try JSONDecoder().decode(
            [String: AnyParams.Value].self, from: JSONSerialization.data(withJSONObject: pair["params"]!)
        )
        let logic = try Shared.logic()
        let demo = try await logic.demo()
        _ = try await logic.open(demo.text, today: demo.today)
        let type = try #require(Self.types[name])
        let actual = try await encoded(type, name, AnyParams(values: params), on: logic)
        let expected = try JSONSerialization.data(withJSONObject: Golden.withoutNulls(pair["output"]!))
        #expect(try sameJSON(actual, expected), "\(name) drifted from its golden")
    }

    private func encoded<View: Codable & Sendable>(
        _: View.Type, _ name: String, _ params: AnyParams, on logic: SharedLogic
    ) async throws -> Data {
        try JSONEncoder().encode(try await logic.view(name, params) as View)
    }
}
