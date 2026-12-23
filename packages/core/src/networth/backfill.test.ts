import { describe, expect, it } from "vitest";
import { account, tx } from "../insights/testkit.ts";
import { netWorthSeries } from "./index.ts";

const filled = { backfill: true };
const joined = account({ id: "plaid:card", source: "plaid" });
const tombstone = account({ id: "monarch:card", source: "monarch", closedOn: "2026-12-10" });
const balances = [{ accountId: "plaid:card", date: "2026-12-10", balanceCents: 5_000 }];
const history = [
  tx({ id: "monarch:t1", accountId: "plaid:card", date: "2026-02-01", amountCents: 1_000 }),
  tx({ id: "plaid:t2", accountId: "plaid:card", date: "2026-06-01", amountCents: 2_000 }),
];

describe("backfill for joined accounts", () => {
  it("walks back through the full year when the tombstone holds no balances", () => {
    const input = { accounts: [joined, tombstone], balances, transactions: history };
    expect(netWorthSeries(input, "2026-01-01", "2026-12-10", filled)).toEqual([
      {
        date: "2026-01-01",
        cashCents: 2_000,
        investmentsCents: 0,
        otherCents: 0,
        assetsCents: 2_000,
        liabilitiesCents: 0,
      },
      {
        date: "2026-02-01",
        cashCents: 3_000,
        investmentsCents: 0,
        otherCents: 0,
        assetsCents: 3_000,
        liabilitiesCents: 0,
      },
      {
        date: "2026-06-01",
        cashCents: 5_000,
        investmentsCents: 0,
        otherCents: 0,
        assetsCents: 5_000,
        liabilitiesCents: 0,
      },
      {
        date: "2026-12-10",
        cashCents: 5_000,
        investmentsCents: 0,
        otherCents: 0,
        assetsCents: 5_000,
        liabilitiesCents: 0,
      },
    ]);
  });

  it("still stops at the close of a ledger account that kept its balances", () => {
    const input = {
      accounts: [joined, tombstone],
      balances: [...balances, { accountId: "monarch:card", date: "2026-11-01", balanceCents: 1 }],
      transactions: history,
    };
    expect(netWorthSeries(input, "2026-01-01", "2026-12-10", filled)[0]?.date).toBe("2026-11-01");
  });

  it("is not blocked by an open statement-fed account", () => {
    const input = {
      accounts: [joined, tombstone, account({ id: "statement", source: "manual" })],
      balances,
      transactions: history,
    };
    expect(netWorthSeries(input, "2026-01-01", "2026-12-10", filled)[0]?.date).toBe("2026-01-01");
  });
});

describe("backfill when the first balance is read before a transfer", () => {
  const savings = account({ id: "plaid:savings", source: "plaid" });
  const balance = (date: string, balanceCents: number) => ({
    accountId: savings.id,
    date,
    balanceCents,
  });
  const row = (id: string, accountId: string, amountCents: number) =>
    tx({ id, accountId, date: "2026-12-10", amountCents });

  it("keeps a charge of the same amount as the transfer the balance missed", () => {
    const input = {
      accounts: [savings],
      balances: [balance("2026-12-10", 5_000), balance("2026-12-11", 6_000)],
      transactions: [row("charge", savings.id, 1_000), row("in", savings.id, 1_000)],
      transfers: [
        {
          out: { accountId: "plaid:checking", date: "2026-12-10", cents: -1_000 },
          into: { accountId: savings.id, date: "2026-12-10", cents: 1_000 },
        },
      ],
    };
    const series = netWorthSeries(input, "2026-12-09", "2026-12-11", filled);
    expect(series[0]?.cashCents).toBe(4_000);
  });
});
