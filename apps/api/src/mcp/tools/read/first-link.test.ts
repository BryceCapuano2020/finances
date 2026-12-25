import { expect, it } from "vitest";
import { testD1 } from "../../../../test/d1.ts";
import { call, readContext } from "../../../../test/mcp-read.ts";
import { fakePlaid, plaidEnv, seedItem } from "../../../../test/plaid/fake.ts";
import { d1Ledger } from "../../../db/ledger.ts";
import { runPlaidSync } from "../../../sources/plaid/source.ts";
import { getHoldings } from "./holdings.ts";
import { getInvestments } from "./investments.ts";

const bank = (balance: number) => ({
  "/accounts/get": {
    item: { item_id: "item-1", error: null },
    accounts: [
      {
        account_id: "brk",
        name: "Roth IRA",
        type: "investment",
        subtype: "roth",
        balances: { current: balance },
      },
    ],
  },
  "/transactions/sync": {
    added: [],
    modified: [],
    removed: [],
    next_cursor: "c",
    has_more: false,
  },
  "/investments/holdings/get": {
    holdings: [{ account_id: "brk", security_id: "s", quantity: 10, institution_value: balance }],
    securities: [{ security_id: "s", ticker_symbol: "VTI" }],
  },
  "/investments/transactions/get": {
    total_investment_transactions: 1,
    investment_transactions: [
      {
        investment_transaction_id: "d",
        account_id: "brk",
        date: "2029-01-05",
        amount: -500,
        quantity: 0,
        type: "cash",
        subtype: "contribution",
      },
    ],
  },
});

const linked = async (days: string[], latest = 10_000, range: object = {}) => {
  const db = testD1();
  const items = await seedItem(db);
  for (const day of days) {
    const now = `${day}T12:00:00Z`;
    await items.requestSync("item-1", now);
    await runPlaidSync(plaidEnv(db), {
      fetch: fakePlaid(bank(day === days.at(-1) ? latest : 10_000)).fetchFn,
      now: () => new Date(now),
    });
  }
  const today = days.at(-1) as string;
  const now = `${today}T12:00:00Z`;
  const ctx = () => readContext({}, { ledger: d1Ledger(db, () => now), today, now });
  const data = async (tool: typeof getInvestments | typeof getHoldings) =>
    (await call(tool, range, ctx())).data as Record<string, any>;
  return { investments: await data(getInvestments), holdings: await data(getHoldings) };
};

const withheld = {
  twr_pct: null,
  start_value_cents: null,
  market_change_cents: null,
  net_contributions_cents: null,
};

it("states no return in the first 30 days, as the screen shows none", async () => {
  const { investments, holdings } = await linked(["2030-11-07", "2030-11-10"]);
  expect(investments).toMatchObject({
    portfolio_value_cents: 1_000_000,
    twr_pct: null,
    twr_annualized_pct: null,
    benchmark: null,
    returns_trusted: false,
    net_contributions_untrusted: true,
  });
  expect(holdings.portfolio).toMatchObject(withheld);
  expect(holdings.accounts[0]).toMatchObject({ ...withheld, twr_annualized_pct: null });
});

it("states them once there are 30 days", async () => {
  const { investments, holdings } = await linked(["2030-10-01", "2030-11-10"], 10_100);
  expect(investments).toMatchObject({ twr_pct: 1, returns_trusted: true });
  expect(holdings.portfolio).toMatchObject({ twr_pct: 1, market_change_cents: 10_000 });
  expect(holdings.accounts[0]).toMatchObject({ twr_pct: 1, market_change_cents: 10_000 });
});

it("states them for a range shorter than 30 days once the screen shows them", async () => {
  const { investments, holdings } = await linked(["2030-10-01", "2030-11-10"], 10_100, {
    from: "2030-11-01",
    to: "2030-11-10",
  });
  expect(investments).toMatchObject({ returns_trusted: true });
  expect(holdings.portfolio.twr_pct).not.toBeNull();
});
