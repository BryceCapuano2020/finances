extension AppStore {
    public func setPlan(_ key: String, to text: String, in params: BudgetParams, applied: Applied? = nil) async throws {
        try await apply(
            "budgetPlan", PlanInput(month: params.month, keep: params.keep, opened: params.opened, key: key, text: text),
            applied: applied)
    }

    public func setBillPlan(
        _ billId: String, month: String, to text: String, applied: Applied? = nil
    ) async throws {
        try await apply("billPlan", BillPlanInput(id: billId, month: month, text: text), applied: applied)
    }

    public func toggleBudgetLine(_ categoryId: String) async throws {
        try await apply("budgetOff", CategoryInput(id: categoryId))
    }

    public func setFund(
        _ categoryId: String, target: String? = nil, due: String? = nil, remove: Bool = false, applied: Applied? = nil
    ) async throws {
        try await apply(
            "budgetFund", FundInput(id: categoryId, target: target, due: due, remove: remove), applied: applied)
    }

    public func saveSuggested(_ params: SuggestParams, applied: Applied? = nil) async throws {
        try await apply("budgetSuggested", params, applied: applied)
    }

    public func compareBudget(_ value: String) async throws {
        try await apply("budgetCompare", ValueInput(value: value))
    }

    public func markBill(_ id: String, isBill: Bool, applied: Applied? = nil) async throws {
        try await apply("billMark", MarkInput(id: id, isBill: isBill), applied: applied)
    }

    public func saveEntry(_ id: String?, _ draft: ScheduleDraft, applied: Applied? = nil) async throws {
        try await apply("scheduleSave", EntryInput(id: id, draft: draft), applied: applied)
    }

    public func decideEntries(_ ids: [String], _ decision: String, applied: Applied? = nil) async throws {
        try await apply("scheduleDecide", DecideInput(ids: ids, decision: decision), applied: applied)
    }

    public func answerOffer(_ id: String, _ reason: String, accept: Bool) async throws {
        try await apply("scheduleOffer", OfferInput(id: id, reason: reason, accept: accept))
    }

    public func deleteEntry(_ id: String, applied: Applied? = nil) async throws {
        try await apply("scheduleDelete", CategoryInput(id: id), applied: applied)
    }
}

private struct PlanInput: Encodable, Sendable {
    let month: String
    let keep: [String]
    let opened: Bool
    let key: String
    let text: String
}

private struct BillPlanInput: Encodable, Sendable {
    let id: String
    let month: String
    let text: String
}

private struct CategoryInput: Encodable, Sendable {
    let id: String
}

private struct FundInput: Encodable, Sendable {
    let id: String
    let target: String?
    let due: String?
    let remove: Bool
}

private struct ValueInput: Encodable, Sendable {
    let value: String
}

private struct MarkInput: Encodable, Sendable {
    let id: String
    let isBill: Bool
}

private struct EntryInput: Encodable, Sendable {
    let id: String?
    let draft: ScheduleDraft
}

private struct DecideInput: Encodable, Sendable {
    let ids: [String]
    let decision: String
}

private struct OfferInput: Encodable, Sendable {
    let id: String
    let reason: String
    let accept: Bool
}
