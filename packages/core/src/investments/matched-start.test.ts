import { describe, expect, it } from "vitest";
import { account } from "../insights/testkit.ts";
import { portfolioReturns } from "./portfolio-returns.ts";

const DAY = "2030-11-01";
const invest = (id: string, balanceCents: number) =>
  account({ id, source: "plaid", type: "investment", balanceCents });
const at = (accountId: string, date: string, balanceCents: number) => ({
  accountId,
  date,
  balanceCents,
});

const balances = [
  at("plaid:first", "2030-10-01", 1_000_000),
  at("plaid:first", DAY, 600_000),
  at("plaid:second", DAY, 400_000),
];
const accounts = [invest("plaid:first", 600_000), invest("plaid:second", 400_000)];

describe("the start value after an import's history moved to one of its accounts", () => {
  it("counts the money the other account holds once", () => {
    const input = { accounts, balances, flows: [], prices: [], matched: { "plaid:first": DAY } };
    const { portfolio } = portfolioReturns(input, "2030-10-01", "2030-11-05");
    expect(portfolio.startValueCents).toBe(1_000_000);
    expect(portfolio.valueChangeCents).toBe(0);
  });

  it("takes nothing off when no import was matched", () => {
    const input = { accounts, balances, flows: [], prices: [] };
    const { portfolio } = portfolioReturns(input, "2030-10-01", "2030-11-05");
    expect(portfolio.startValueCents).toBe(1_400_000);
  });
});
