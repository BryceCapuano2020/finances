import { describe, expect, it } from "vitest";
import type { Transaction } from "../domain.ts";
import { matchesRule } from "./match.ts";
import { amountBetween, ruleCriteriaFor, ruleCriteriaIssue } from "./rule-criteria.ts";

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

describe("a manual statement rule", () => {
  it("matches money in and money out", () => {
    const rule = { id: "r", criteria: { statementContains: "Riley Chen" }, actions: {} };
    expect(matchesRule(rule, row(-2500))).toBe(true);
    expect(matchesRule(rule, row(5000))).toBe(true);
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

describe("amountBetween", () => {
  it("keeps a range whose end is at or above its start", () => {
    expect(amountBetween(1_000, 2_500)).toEqual({ op: "between", cents: 1_000, toCents: 2_500 });
    expect(amountBetween(1_000, 1_000)).toEqual({ op: "between", cents: 1_000, toCents: 1_000 });
  });
  it("refuses a range whose end is below its start", () => {
    expect(amountBetween(5_000, 1_000)).toBeNull();
  });
});

describe("ruleCriteriaFor on an ACH line", () => {
  it("offers no person rule when only trailer text is left", () => {
    const rawDescription = "VENMO PAYMENT 1000000000 WEB ID: 2000000000";
    expect(ruleCriteriaFor({ rawDescription, amountCents: -4000 })).toBeNull();
  });
});
