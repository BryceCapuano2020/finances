import { describe, expect, it } from "vitest";
import type { RuleCriteria } from "../domain.ts";
import { rule, tx } from "../insights/testkit.ts";
import { matchesRule } from "./match.ts";

const matches = (criteria: RuleCriteria, over = {}) =>
  matchesRule(rule({ id: "r", criteria }), tx({ id: "t", ...over }));

describe("matchesRule", () => {
  it("matches every transaction when there are no criteria", () => {
    expect(matches({})).toBe(true);
  });

  it("matches merchant eq ignoring case", () => {
    const criteria: RuleCriteria = { merchant: { op: "eq", value: "COFFEE co" } };
    expect(matches(criteria, { merchant: "Coffee Co" })).toBe(true);
    expect(matches(criteria, { merchant: "Coffee Co 2" })).toBe(false);
  });

  it("matches merchant contains ignoring case", () => {
    const criteria: RuleCriteria = { merchant: { op: "contains", value: "coffee" } };
    expect(matches(criteria, { merchant: "The COFFEE Shop" })).toBe(true);
    expect(matches(criteria, { merchant: "Tea" })).toBe(false);
  });

  it("matches the statement text", () => {
    const criteria: RuleCriteria = { statementContains: "pos debit" };
    expect(matches(criteria, { rawDescription: "POS DEBIT 123" })).toBe(true);
    expect(matches(criteria, { rawDescription: "ACH" })).toBe(false);
  });

  it("compares expense amounts on absolute cents", () => {
    const eq: RuleCriteria = { amount: { op: "eq", cents: 500 } };
    expect(matches(eq, { amountCents: -500 })).toBe(true);
    expect(matches(eq, { amountCents: -501 })).toBe(false);
  });

  it("never matches an amount rule against income", () => {
    expect(matches({ amount: { op: "eq", cents: 500 } }, { amountCents: 500 })).toBe(false);
    expect(matches({ amount: { op: "lt", cents: 10000 } }, { amountCents: 5000 })).toBe(false);
    expect(
      matches({ amount: { op: "between", cents: 100, toCents: 900 } }, { amountCents: 500 }),
    ).toBe(false);
  });

  it("handles gt and lt as strict", () => {
    expect(matches({ amount: { op: "gt", cents: 500 } }, { amountCents: -500 })).toBe(false);
    expect(matches({ amount: { op: "gt", cents: 500 } }, { amountCents: -501 })).toBe(true);
    expect(matches({ amount: { op: "lt", cents: 500 } }, { amountCents: -500 })).toBe(false);
    expect(matches({ amount: { op: "lt", cents: 500 } }, { amountCents: -499 })).toBe(true);
  });

  it("handles between as inclusive", () => {
    const criteria: RuleCriteria = { amount: { op: "between", cents: 100, toCents: 200 } };
    expect(matches(criteria, { amountCents: -100 })).toBe(true);
    expect(matches(criteria, { amountCents: -200 })).toBe(true);
    expect(matches(criteria, { amountCents: -201 })).toBe(false);
    expect(matches(criteria, { amountCents: -99 })).toBe(false);
  });

  it("limits to the listed accounts", () => {
    const criteria: RuleCriteria = { accountIds: ["a1", "a2"] };
    expect(matches(criteria, { accountId: "a2" })).toBe(true);
    expect(matches(criteria, { accountId: "a3" })).toBe(false);
  });

  it("needs every criterion to match", () => {
    const criteria: RuleCriteria = {
      merchant: { op: "contains", value: "shop" },
      accountIds: ["a1"],
    };
    expect(matches(criteria, { merchant: "Shop", accountId: "a1" })).toBe(true);
    expect(matches(criteria, { merchant: "Shop", accountId: "a9" })).toBe(false);
    expect(matches(criteria, { merchant: "Cafe", accountId: "a1" })).toBe(false);
  });
});
