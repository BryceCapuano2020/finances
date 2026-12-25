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
    const input = {
      accounts,
      balances,
      flows: [],
      prices: [],
      takeovers: new Map([[DAY, [["plaid:first"]]]]),
    };
    const { portfolio } = portfolioReturns(input, "2030-10-01", "2030-11-05");
    expect(portfolio.startValueCents).toBe(1_000_000);
    expect(portfolio.valueChangeCents).toBe(0);
  });

  it("follows the history to the bank linked again", () => {
    const takeovers = new Map([[DAY, [["plaid:gone", "plaid:first"]]]]);
    const input = { accounts, balances, flows: [], prices: [], takeovers };
    const { portfolio } = portfolioReturns(input, "2030-10-01", "2030-11-05");
    expect(portfolio.startValueCents).toBe(1_000_000);
  });

  it("keeps a risen market's gain out of the start", () => {
    const risen = [
      at("plaid:first", "2030-10-31", 1_000_000),
      at("plaid:first", DAY, 618_000),
      at("plaid:second", DAY, 412_000),
    ];
    const takeovers = new Map([[DAY, [["plaid:first"]]]]);
    const now = [invest("plaid:first", 618_000), invest("plaid:second", 412_000)];
    const input = { accounts: now, balances: risen, flows: [], prices: [], takeovers };
    const { portfolio } = portfolioReturns(input, "2030-10-01", "2030-11-05");
    expect(portfolio.startValueCents).toBe(1_000_000);
    expect(portfolio.valueChangeCents).toBe(30_000);
  });

  it("takes nothing off when no import was matched", () => {
    const input = { accounts, balances, flows: [], prices: [] };
    const { portfolio } = portfolioReturns(input, "2030-10-01", "2030-11-05");
    expect(portfolio.startValueCents).toBe(1_400_000);
  });
});
