import type { Rule } from "@finances/core";
import { describe, expect, it } from "vitest";
import { draftFromRule, emptyDraft, ruleFromDraft } from "./ruleDraft.ts";

const full: Rule = {
  id: "r1",
  criteria: {
    merchant: { op: "contains", value: "Cafe" },
    amount: { op: "between", cents: 1000, toCents: 25050 },
    accountIds: ["a1"],
  },
  actions: {
    setCategoryId: "coffee",
    setMerchant: "Corner Cafe",
    paybackCategoryId: "dining",
    addTags: ["trip"],
    hide: true,
  },
};

describe("ruleDraft", () => {
  it("round trips every condition and action", () => {
    const { id: _id, ...body } = full;
    expect(ruleFromDraft(draftFromRule(full))).toEqual(body);
  });

  it("starts empty and refuses to save without a condition or an action", () => {
    expect(ruleFromDraft(emptyDraft())).toBeNull();
    const merchantOnly = { ...emptyDraft(), merchant: "Cafe" };
    expect(ruleFromDraft(merchantOnly)).toBeNull();
    expect(ruleFromDraft({ ...merchantOnly, categoryId: "coffee" })).not.toBeNull();
  });

  it("drops blank fields", () => {
    const draft = { ...emptyDraft(), merchant: "  Cafe ", categoryId: "coffee", rename: " " };
    expect(ruleFromDraft(draft)).toEqual({
      criteria: { merchant: { op: "eq", value: "Cafe" } },
      actions: { setCategoryId: "coffee" },
    });
  });

  it("writes over, under and exactly amounts in cents", () => {
    const base = { ...emptyDraft(), categoryId: "c", from: "$1,250.5" };
    expect(ruleFromDraft({ ...base, amountOp: "gt" })?.criteria.amount).toEqual({
      op: "gt",
      cents: 125050,
    });
    expect(ruleFromDraft({ ...base, amountOp: "eq" })?.criteria.amount?.op).toBe("eq");
  });

  it("refuses an amount range with a missing or reversed end", () => {
    const base = { ...emptyDraft(), categoryId: "c", amountOp: "between" as const };
    expect(ruleFromDraft({ ...base, from: "10", to: "" })).toBeNull();
    expect(ruleFromDraft({ ...base, from: "10", to: "5" })).toBeNull();
  });

  it("keeps conditions the editor does not show", () => {
    const rule: Rule = {
      id: "r",
      criteria: { statementContains: "ACH", accountIds: ["a", "b"] },
      actions: { linkGoalId: "g", hide: true },
    };
    const { id: _id, ...body } = rule;
    expect(ruleFromDraft(draftFromRule(rule))).toEqual(body);
  });
});
