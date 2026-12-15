import type { Account, ParsedStatement } from "@finances/core";
import { describe, expect, it } from "vitest";
import { importableAccounts, isOwed, openingFor, statementDifference } from "./statementImport.ts";

const parsed: ParsedStatement = {
  rows: [
    { date: "2030-01-05", amount_cents: -2_000, description: "Cafe" },
    { date: "2030-01-20", amount_cents: -3_000, description: "Shop" },
  ],
  start: "2030-01-01",
  end: "2030-01-31",
  closingCents: 5_000,
};

const account = (over: Partial<Account>) =>
  ({ id: "a", source: "manual", type: "cash", ...over }) as Account;

describe("statement import", () => {
  it("offers open manual and Monarch accounts only", () => {
    const list = [
      account({ id: "m" }),
      account({ id: "y", source: "monarch" }),
      account({ id: "p", source: "plaid" }),
      account({ id: "c", closedOn: "2030-01-01" }),
    ];
    expect(importableAccounts(list).map((a) => a.id)).toEqual(["m", "y"]);
  });

  it("derives the opening balance from the closing balance", () => {
    expect(openingFor(parsed, false)).toBe(10_000);
    expect(openingFor({ ...parsed, closingCents: null }, false)).toBeNull();
  });

  it("reads balances on liabilities as the amount owed", () => {
    expect(isOwed(account({ type: "credit" }))).toBe(true);
    expect(openingFor(parsed, true)).toBe(0);
    expect(statementDifference(parsed, 0, 5_000, true)).toBe(0);
    expect(statementDifference(parsed, 0, 5_000, false)).not.toBe(0);
  });

  it("reports the gap when the balances do not tie", () => {
    expect(statementDifference(parsed, 10_000, 5_000, false)).toBe(0);
    expect(statementDifference(parsed, 10_000, 4_000, false)).toBe(-1_000);
  });
});
