import { describe, expect, it } from "vitest";
import type { Transaction } from "../domain.ts";
import { matchesRule } from "./match.ts";
import { ruleCriteriaFor, ruleCriteriaIssue } from "./rule-criteria.ts";

const row = (amountCents: number) =>
  ({
    id: `t${amountCents}`,
    accountId: "checking",
    amountCents,
    rawDescription: "VENMO PAYMENT RILEY CHEN",
    merchant: "Venmo",
  }) as unknown as Transaction;

describe("ruleCriteriaFor", () => {
  const rule = (charge: boolean) => ({
    id: "r",
    criteria: ruleCriteriaFor({ statementContains: "Riley Chen" }, charge),
    actions: { setCategoryId: "dining" },
  });

  it("limits a person rule from a charge to money out", () => {
    expect(rule(true).criteria).toEqual({
      statementContains: "Riley Chen",
      amount: { op: "gt", cents: 0 },
    });
    expect(matchesRule(rule(true), row(-2500))).toBe(true);
    expect(matchesRule(rule(true), row(5000))).toBe(false);
  });

  it("leaves a merchant rule and a given amount unchanged", () => {
    const merchant = { merchant: { op: "eq" as const, value: "Corner Market" } };
    expect(ruleCriteriaFor(merchant, true)).toEqual(merchant);
    const amount = { statementContains: "Riley Chen", amount: { op: "lt" as const, cents: 900 } };
    expect(ruleCriteriaFor(amount, true)).toEqual(amount);
  });

  it("leaves a person rule alone when it is not from a charge", () => {
    expect(rule(false).criteria).toEqual({ statementContains: "Riley Chen" });
  });
});

describe("ruleCriteriaIssue", () => {
  it.each([
    [{}],
    [{ merchant: { op: "eq" as const, value: "" } }],
    [{ merchant: { op: "contains" as const, value: "  " } }],
    [{ statementContains: "" }],
    [{ statementContains: " " }],
    [{ merchant: { op: "eq" as const, value: "Corner Market" }, statementContains: "" }],
    [{ accountIds: [] }],
  ])("refuses %j", (criteria) => {
    expect(ruleCriteriaIssue(criteria)).toEqual(expect.any(String));
  });

  it.each([
    [{ merchant: { op: "eq" as const, value: "Corner Market" } }],
    [{ statementContains: "RILEY CHEN" }],
    [{ amount: { op: "gt" as const, cents: 0 } }],
    [{ accountIds: ["checking"] }],
  ])("accepts %j", (criteria) => {
    expect(ruleCriteriaIssue(criteria)).toBeNull();
  });
});
