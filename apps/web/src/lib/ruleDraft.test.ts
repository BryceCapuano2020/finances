import type { Rule } from "@finances/core";
import { describe, expect, it } from "vitest";
import { draftFromRule, draftIssues, emptyDraft, ruleFromDraft } from "./ruleDraft.ts";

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

  it("refuses a rule whose only text is blank", () => {
    const draft = {
      ...emptyDraft(),
      categoryId: "c",
      merchant: " ",
      kept: { statementContains: " " },
    };
    expect(ruleFromDraft(draft)).toBeNull();
  });

  it("limits a new person rule to money out", () => {
    const draft = { ...emptyDraft(), categoryId: "c", kept: { statementContains: "Riley Chen" } };
    expect(ruleFromDraft(draft, true)?.criteria).toEqual({
      statementContains: "Riley Chen",
      amount: { op: "gt", cents: 0 },
    });
    expect(ruleFromDraft(draft)?.criteria).toEqual({ statementContains: "Riley Chen" });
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

  it("round trips a statement condition and drops a blank one", () => {
    const rule: Rule = {
      id: "r",
      criteria: { statementContains: "ACH" },
      actions: { hide: true },
    };
    const draft = draftFromRule(rule);
    expect(draft.statement).toBe("ACH");
    const { id: _id, ...body } = rule;
    expect(ruleFromDraft(draft)).toEqual(body);
    expect(ruleFromDraft({ ...draft, statement: "   " })).toBeNull();
    expect(ruleFromDraft({ ...draft, statement: " ACH " })?.criteria.statementContains).toBe("ACH");
  });

  it("keeps an account list the editor cannot show", () => {
    const rule: Rule = {
      id: "r",
      criteria: { accountIds: ["a", "b"] },
      actions: { hide: true },
    };
    const { id: _id, ...body } = rule;
    expect(ruleFromDraft(draftFromRule(rule))).toEqual(body);
  });
});

describe("draftIssues", () => {
  const base = { ...emptyDraft(), merchant: "Cafe", categoryId: "coffee" };

  it("has none for a complete draft", () => {
    expect(draftIssues(base)).toEqual({});
  });

  it("marks a blank amount", () => {
    expect(draftIssues({ ...base, amountOp: "gt", from: "" }).amount).toBe("Enter an amount");
  });

  it("marks a range that ends before it starts", () => {
    const d = { ...base, amountOp: "between" as const, from: "50", to: "10" };
    expect(draftIssues(d).amount).toBe("To must be at least From");
  });

  it("marks a payback rule that can never fire on a charge amount", () => {
    const d = {
      ...base,
      categoryId: "",
      amountOp: "gt" as const,
      from: "10",
      paybackCategoryId: "dining",
    };
    expect(draftIssues(d).payback).toBe("Needs money in, Amount is money out");
  });

  it("marks a payback rule that also sets a category", () => {
    expect(draftIssues({ ...base, paybackCategoryId: "dining" }).payback).toBe(
      "Category takes priority",
    );
  });
});
