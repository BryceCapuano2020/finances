import Testing
@testable import FinancesKit

private let planned = snapshotText(extra: #","preferences":{"planCompare":"plan"},"schedule":[]"#)

@MainActor
struct BudgetEditTests {
    private func store(_ writer: ReplyWriter) async throws -> AppStore {
        let store = try makeStore(snapshots: FakeSnapshots(fresh: .success(planned)), writer: writer)
        await store.load(demo: false)
        return store
    }

    private func plan(_ store: AppStore) async -> String? {
        let view: BudgetView? = await store.view("budget", BudgetParams(month: "2030-01"))
        return view?.flexible?.rows.first?.cell?.text
    }

    @Test func aTypedPlanShowsBeforeItsSaveLandsAndUndoSendsTheOldAmount() async throws {
        let writer = ReplyWriter(holding: true)
        let store = try await store(writer)
        let save = Task { try await store.setPlan("row:c1", to: "450", in: BudgetParams(month: "2030-01")) }
        await writer.gate.reached()
        #expect(await plan(store) == "$450")
        #expect(store.undoable?.label == "Plan saved")
        await writer.gate.open()
        try await save.value
        try await store.undo()
        #expect(await plan(store) == "$300")
        #expect(writer.lines == ["PUT api/budget/2030-01/c1", "PUT api/budget/2030-01/c1"])
    }

    @Test func anEmptiedSuggestionSavesTheSuggestedAmount() async throws {
        let writer = ReplyWriter()
        let history = ["2029-10", "2029-11", "2029-12"].map { month in
            #"{"id":"h\#(month)","accountId":"a1","categoryId":"c1","date":"\#(month)-05","amountCents":-20000,"merchant":"Store","rawDescription":"Store","notes":"","pending":false,"reviewed":true},"#
        }.joined()
        let unplanned = planned
            .replacingOccurrences(of: #"{"month":"2030-01","categoryId":"c1","plannedCents":30000,"rolloverCents":0}"#, with: "")
            .replacingOccurrences(of: #""transactions":["#, with: #""transactions":["# + history)
        let store = try makeStore(snapshots: FakeSnapshots(fresh: .success(unplanned)), writer: writer)
        await store.load(demo: false)
        let emptied = SuggestParams(month: "2030-01", draft: ["c1": ""])
        let suggestion: BudgetSuggestView? = await store.view("budgetSuggest", emptied)
        #expect(suggestion?.lines.first?.error == "Invalid")
        try await store.saveSuggested(emptied) { _ in }
        #expect(writer.lines == ["PUT api/budget/2030-01"])
        let view: BudgetView? = await store.view("budget", BudgetParams(month: "2030-01"))
        #expect(view?.flexible?.rows.first?.cell?.text == "$200")
    }

    @Test func aFailedSaveTakesTheAmountBack() async throws {
        let store = try await store(ReplyWriter(failing: [1]))
        await #expect(throws: ApiError.status(500)) {
            try await store.setPlan("row:c1", to: "450", in: BudgetParams(month: "2030-01"))
        }
        #expect(await plan(store) == "$300")
        #expect(store.undoable == nil)
    }

    @Test func aRefusedEntryCarriesTheMessageAndSendsNothing() async throws {
        let writer = ReplyWriter()
        let store = try await store(writer)
        let form: ScheduleForm? = await store.view("scheduleDraft", ScheduleFormParams(id: nil))
        let draft = try #require(form?.draft)
        await #expect(throws: SharedLogicError.failed("Name is needed")) {
            try await store.saveEntry(nil, draft)
        }
        #expect(writer.lines.isEmpty)
    }

    @Test func anAddedBillIsListedAndPosted() async throws {
        let writer = ReplyWriter(holding: true)
        let store = try await store(writer)
        let form: ScheduleForm? = await store.view("scheduleDraft", ScheduleFormParams(id: nil))
        var draft = try #require(form?.draft)
        draft.name = "Water"
        draft.amount = "45"
        let filled = draft
        let save = Task { try await store.saveEntry(nil, filled) }
        await writer.gate.reached()
        let list: ScheduleView? = await store.view("schedule")
        #expect(list?.groups.flatMap(\.rows).map(\.title) == ["Water"])
        await writer.gate.open()
        try await save.value
        #expect(writer.lines == ["POST api/schedule"])
    }
}
