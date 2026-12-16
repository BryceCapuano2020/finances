import { describe, expect, it } from "vitest";
import type { Transaction } from "../domain.ts";
import { matchesRule } from "./match.ts";
import { chargesOnly, ruleCriteriaFor, ruleCriteriaIssue } from "./rule-criteria.ts";

const row = (amountCents: number) =>
  ({
    id: `t${amountCents}`,
    accountId: "checking",
    amountCents,
    rawDescription: "VENMO PAYMENT RILEY CHEN",
    merchant: "Venmo",
  }) as unknown as Transaction;

describe("ruleCriteriaFor", () => {
  const tx = (merchant: string, rawDescription: string, amountCents: number) =>
    ({ merchant, rawDescription, amountCents }) as Pick<
      Transaction,
      "merchant" | "rawDescription" | "amountCents"
    >;

  it("keys a peer charge on the person and money out", () => {
    const criteria = ruleCriteriaFor(tx("Venmo", "VENMO PAYMENT RILEY CHEN", -2500));
    expect(criteria).toEqual({ statementContains: "Riley Chen", amount: { op: "gt", cents: 0 } });
    const rule = { id: "r", criteria: criteria ?? {}, actions: { setCategoryId: "dining" } };
    expect(matchesRule(rule, row(-2500))).toBe(true);
    expect(matchesRule(rule, row(5000))).toBe(false);
  });

  it("gives nothing for a received peer row", () => {
    expect(ruleCriteriaFor(tx("Venmo", "VENMO PAYMENT RILEY CHEN", 5000))).toBeNull();
  });

  it("gives nothing for a peer row with no person", () => {
    expect(ruleCriteriaFor(tx("Venmo", "VENMO PAYMENT", -2500))).toBeNull();
  });

  it("gives nothing for a non-peer row", () => {
    expect(ruleCriteriaFor(tx("Corner Market", "CORNER MARKET 0042", -2500))).toBeNull();
  });
});

describe("chargesOnly", () => {
  it("limits a new statement-only rule to money out", () => {
    expect(chargesOnly({ statementContains: "Riley Chen" }, true)).toEqual({
      statementContains: "Riley Chen",
      amount: { op: "gt", cents: 0 },
    });
  });

  it("leaves other rules and edits unchanged", () => {
    const merchant = { merchant: { op: "eq" as const, value: "Corner Market" } };
    expect(chargesOnly(merchant, true)).toEqual(merchant);
    const amount = { statementContains: "Riley Chen", amount: { op: "lt" as const, cents: 900 } };
    expect(chargesOnly(amount, true)).toEqual(amount);
    expect(chargesOnly({ statementContains: "Riley Chen" }, false)).toEqual({
      statementContains: "Riley Chen",
    });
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
