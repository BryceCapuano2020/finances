import { describe, expect, it } from "vitest";
import { importStatement } from "../commands/import-statement.ts";
import { mergeAccounts } from "../commands/merge-accounts.ts";
import { updateTransactions } from "../commands/update-transactions.ts";
import type { Account } from "../domain.ts";
import { netWorthSeries } from "../networth/index.ts";
import { netWorthView } from "../networth/view.ts";
import { handBalances, withHandBalances } from "./hand.ts";

const account = (over: Partial<Account>): Account => ({
  id: "bank",
  source: "plaid",
  externalId: "bank",
  name: "Checking",
  institution: "Test Bank",
  type: "cash",
  subtype: "checking",
  balanceCents: 100_000,
  updatedAt: "2030-03-01T00:00:00Z",
  ...over,
});

const bank = account({});
const wallet = account({
  id: "hand:w",
  source: "manual",
  balanceCents: 5_000,
  openedOn: "2030-03-10",
});
const days = [
  { accountId: "hand:w", date: "2030-03-12", cents: -700 },
  { accountId: "hand:w", date: "2030-03-08", cents: -300 },
];
const stored = [
  { accountId: "bank", date: "2030-03-01", balanceCents: 100_000 },
  { accountId: "bank", date: "2030-03-14", balanceCents: 100_000 },
];

const opening = { accountId: "hand:w", date: "2030-03-10", cents: 5_000 };
const history = handBalances([opening], days);

describe("the balance of an account made by hand", () => {
  it("is the starting balance plus every row", () => {
    expect(withHandBalances([bank, wallet], days).map((a) => a.balanceCents)).toEqual([
      100_000, 4_000,
    ]);
  });

  it("runs by day from the first day it exists", () => {
    expect(history.map((b) => [b.date, b.balanceCents])).toEqual([
      ["2030-03-08", 4_700],
      ["2030-03-10", 4_700],
      ["2030-03-12", 4_000],
    ]);
  });

  it("counts from that day, with nothing carried back before it", () => {
    const points = netWorthSeries(
      {
        accounts: withHandBalances([bank, wallet], days),
        balances: [...stored, ...history],
        transactions: [],
      },
      "2030-03-01",
      "2030-03-14",
      { backfill: true },
    );
    const on = (date: string) => points.find((p) => p.date === date)?.cashCents;
    expect([on("2030-03-01"), on("2030-03-08"), on("2030-03-12")]).toEqual([
      100_000, 104_700, 104_000,
    ]);
  });

  it("does not call its arrival a gain", () => {
    const accounts = withHandBalances([bank, wallet], days);
    const points = netWorthSeries(
      { accounts, balances: [...stored, ...history], transactions: [] },
      "2030-03-01",
      "2030-03-14",
      { backfill: true, perAccount: true },
    );
    expect(netWorthView(points, accounts, "2030-03-14", "1M").changeCents).toBe(-700);
  });

  it("keeps a day at nothing that a bank glitch would be smoothed over", () => {
    const emptied = handBalances(
      [opening],
      [
        { accountId: "hand:w", date: "2030-03-11", cents: -5_000 },
        { accountId: "hand:w", date: "2030-03-12", cents: 5_000 },
      ],
    );
    const points = netWorthSeries(
      { accounts: [wallet], balances: emptied, transactions: [] },
      "2030-03-10",
      "2030-03-12",
      { backfill: false },
    );
    expect(points.map((p) => p.cashCents)).toEqual([5_000, 0, 5_000]);
  });
});

describe("an account made by hand is no import", () => {
  const row = { id: "hand:w", source: "manual", opened_on: "2030-03-10" };
  const refusal = { ok: false, code: "invalid_input" };

  it("takes no rows moved from another account", () => {
    const edit = { ids: ["t1"], set: {}, account: "hand:w" };
    const rows = [{ id: "t1", account_id: "bank" }, null, row];
    expect(updateTransactions.plan(rows, edit, "")).toMatchObject(refusal);
  });

  it("is never merged", () => {
    const input = { from_account: "hand:w", into_account: "bank", pairs: [], moved: [] };
    expect(mergeAccounts.plan([row, { id: "bank" }], input as never, "")).toMatchObject(refusal);
  });

  it("takes no statement", () => {
    expect(
      importStatement.plan([row], { account_id: "hand:w" } as never, "2030-03-12T00:00:00Z"),
    ).toMatchObject(refusal);
  });
});
