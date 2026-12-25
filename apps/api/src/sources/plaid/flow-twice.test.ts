import { beforeEach, describe, expect, it } from "vitest";
import { testD1 } from "../../../test/d1.ts";
import type { PlaidApi } from "./client.ts";
import { investmentFlows, type PlaidInvestmentTransaction, syncFlows } from "./flows.ts";

let next = 0;
const row = (
  type: string,
  subtype: string | null,
  date: string,
  amount: number,
  account = "a1",
) => ({
  investment_transaction_id: `r${next++}`,
  account_id: account,
  date,
  amount,
  quantity: type === "cash" ? 0 : amount / 100,
  type,
  subtype,
});
const cash = (date: string, dollars: number, account?: string) =>
  row("cash", "contribution", date, -dollars, account);
const buy = (date: string, dollars: number, account?: string) =>
  row("buy", "contribution", date, dollars, account);

let db: D1Database;
const settled = () => db.exec("UPDATE plaid_account_listings SET deposits_first_checked_on = NULL");

beforeEach(async () => {
  db = testD1();
  await db.exec(
    "INSERT INTO accounts (id, source, external_id, name, institution, type, subtype, balance_cents, updated_at) VALUES ('plaid:a1','plaid','a1','B','B','investment','brokerage',0,'2030-10-31'), ('plaid:a2','plaid','a2','I','B','investment','hsa',0,'2030-10-31')",
  );
});

const sync = async (rows: PlaidInvestmentTransaction[], today = "2030-10-31") => {
  const api: PlaidApi = async () =>
    ({ investment_transactions: rows, total_investment_transactions: rows.length }) as never;
  await syncFlows(api, db, "access", ["a1", "a2"], today);
  const stored = await investmentFlows(db, "2000-01-01", "2100-01-01");
  return stored.map((f) => f.amountCents / 100).sort((a, b) => a - b);
};

describe("money a bank lists as a cash row and again as the buy", () => {
  it.each([
    ["the same day", [cash("2030-10-05", 500), buy("2030-10-05", 500)], [500]],
    ["the next day", [cash("2030-10-05", 500), buy("2030-10-06", 500)], [500]],
    ["a buy the day before", [buy("2030-10-05", 500), cash("2030-10-06", 500)], [500, 500]],
    ["a buy two days after", [cash("2030-10-05", 500), buy("2030-10-07", 500)], [500, 500]],
    [
      "a deposit and the buy",
      [row("cash", "deposit", "2030-10-05", -500), buy("2030-10-05", 500)],
      [500],
    ],
    [
      "as two buys of a day",
      [cash("2030-10-05", 500), buy("2030-10-05", 300), buy("2030-10-05", 200)],
      [500],
    ],
    [
      "as two cash rows and one buy",
      [cash("2030-10-05", 300), cash("2030-10-05", 200), buy("2030-10-05", 500)],
      [200, 300],
    ],
    [
      "one cash row for two equal buys",
      [cash("2030-10-05", 500), buy("2030-10-05", 500), buy("2030-10-05", 500)],
      [500, 500],
    ],
    ["another account", [cash("2030-10-05", 500), buy("2030-10-05", 500, "a2")], [500, 500]],
    ["another amount", [cash("2030-10-05", 500), buy("2030-10-05", 499)], [499, 500]],
    [
      "money out",
      [
        row("cash", "withdrawal", "2030-10-05", 200),
        row("sell", "distribution", "2030-10-05", -200),
      ],
      [-200],
    ],
    [
      "money out after the sale",
      [
        row("sell", "distribution", "2030-10-05", -200),
        row("cash", "distribution", "2030-10-06", 200),
      ],
      [-200],
    ],
    [
      "a sale listed the next day",
      [
        row("cash", "withdrawal", "2030-10-05", 200),
        row("sell", "distribution", "2030-10-06", -200),
      ],
      [-200],
    ],
    [
      "a sale two days off",
      [
        row("cash", "withdrawal", "2030-10-07", 200),
        row("sell", "distribution", "2030-10-05", -200),
      ],
      [-200, -200],
    ],
    [
      "in and out",
      [cash("2030-10-05", 200), row("sell", "distribution", "2030-10-05", -200)],
      [-200, 200],
    ],
    [
      "buys a day behind their cash",
      [
        cash("2030-10-01", 100),
        cash("2030-10-02", 100),
        buy("2030-10-02", 100),
        buy("2030-10-03", 100),
      ],
      [100, 100],
    ],
    [
      "sales a day ahead of their cash",
      [
        row("sell", "distribution", "2030-10-01", -100),
        row("sell", "distribution", "2030-10-02", -100),
        row("cash", "withdrawal", "2030-10-02", 100),
        row("cash", "withdrawal", "2030-10-03", 100),
      ],
      [-100, -100],
    ],
    [
      "two payments split on one day",
      [
        cash("2030-10-01", 500),
        cash("2030-10-02", 500),
        buy("2030-10-02", 300),
        buy("2030-10-02", 200),
        buy("2030-10-02", 300),
        buy("2030-10-02", 200),
      ],
      [500, 500],
    ],
    [
      "a split beside another buy",
      [
        cash("2030-10-05", 500),
        buy("2030-10-05", 300),
        buy("2030-10-05", 75),
        buy("2030-10-05", 200),
      ],
      [75, 500],
    ],
    [
      "two payments in one buy beside another",
      [
        cash("2030-10-05", 300),
        cash("2030-10-05", 200),
        cash("2030-10-05", 75),
        buy("2030-10-05", 500),
      ],
      [75, 200, 300],
    ],
  ])("%s", async (_, rows, kept) => {
    expect(await sync(rows)).toEqual(kept);
  });

  it("takes back a buy stored before its cash row came", async () => {
    const bought = buy("2030-10-05", 500);
    expect(await sync([bought])).toEqual([500]);
    expect(await sync([bought, cash("2030-10-05", 500)], "2030-11-01")).toEqual([500]);
  });

  it("does not count a buy again when the days read again cut through a run of them", async () => {
    const rows = [
      cash("2030-10-01", 100),
      cash("2030-10-02", 100),
      buy("2030-10-02", 100),
      buy("2030-10-03", 100),
    ];
    await sync(rows, "2030-10-31");
    await settled();
    const read = rows.filter((r) => r.date >= "2030-10-02");
    expect(await sync(read, "2030-11-01")).toEqual([100, 100]);
  });

  it("leaves a buy on the first day asked as it was decided before", async () => {
    const bought = buy("2030-10-01", 500);
    const paid = cash("2030-09-30", 500);
    await sync([paid, bought]);
    await settled();
    expect(await sync([bought], "2030-11-01")).toEqual([500]);
  });
});

it("reads a buy with no subtype as inside only in an ordinary account", async () => {
  await sync([row("buy", null, "2030-10-05", 5), row("sell", null, "2030-10-05", -5, "a2")]);
  const { results } = await db
    .prepare(
      "SELECT account_id, deposits_unclear_on AS unclear FROM plaid_account_listings ORDER BY 1",
    )
    .all();
  expect(results).toEqual([
    { account_id: "plaid:a1", unclear: null },
    { account_id: "plaid:a2", unclear: "2030-10-05" },
  ]);
});
