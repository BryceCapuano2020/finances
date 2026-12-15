import { describe, expect, it } from "vitest";
import type { Account, DatedBalance, Transaction } from "../domain.ts";
import { account, tx } from "../insights/testkit.ts";
import { netWorthSeries } from "./index.ts";

const DAYS = 1500;
const ACCOUNTS = 30;
const TRANSACTIONS_PER_ACCOUNT = 150;
const FIRST_DAY = Date.parse("2028-01-01");
const DAY_MS = 86_400_000;

const isoDay = (offset: number) => new Date(FIRST_DAY + offset * DAY_MS).toISOString().slice(0, 10);

const types: Account["type"][] = ["cash", "credit", "investment", "loan"];

const accounts = Array.from({ length: ACCOUNTS }, (_, i) =>
  account({ id: `a${i}`, type: types[i % types.length] ?? "cash" }),
);

const balances: DatedBalance[] = accounts.flatMap((a, i) =>
  Array.from({ length: DAYS - 60 }, (_, d) => ({
    accountId: a.id,
    date: isoDay(d + 60),
    balanceCents: (i % 2 ? -1 : 1) * (100_000 + i * 1_000 + d * 37 + ((d * 7919) % 500)),
  })),
);

const dateReads = { count: 0 };

const withCountedDate = (t: Transaction): Transaction => {
  const date = t.date;
  return {
    ...t,
    get date() {
      dateReads.count++;
      return date;
    },
  };
};

const transactions: Transaction[] = accounts.flatMap((a, i) =>
  Array.from({ length: TRANSACTIONS_PER_ACCOUNT }, (_, n) =>
    withCountedDate(
      tx({
        id: `t${i}-${n}`,
        accountId: a.id,
        date: isoDay((n * 5 + i) % 60),
        amountCents: -((n % 9) + 1) * 1_100,
      }),
    ),
  ),
);

const digest = (points: { date: string; assetsCents: number; liabilitiesCents: number }[]) => {
  let hash = 0;
  for (const p of points)
    for (const ch of `${p.date}|${p.assetsCents}|${p.liabilitiesCents}`)
      hash = (hash * 31 + ch.charCodeAt(0)) % 2_147_483_647;
  return { points: points.length, hash };
};

const run = (backfill: boolean) => {
  dateReads.count = 0;
  const points = netWorthSeries({ accounts, balances, transactions }, isoDay(0), isoDay(DAYS - 1), {
    backfill,
    liveEnd: true,
  });
  return { points, transactionDateReads: dateReads.count };
};

describe("netWorthSeries on a four year daily ledger", () => {
  it("returns the same raw series as before the speedup", () => {
    expect(digest(run(false).points)).toEqual({ points: 1440, hash: 694456995 });
  });

  it("returns the same backfilled series as before the speedup", () => {
    expect(digest(run(true).points)).toEqual({ points: 1500, hash: 2017220823 });
  });

  it("reads each transaction date a bounded number of times while backfilling", () => {
    expect(run(true).transactionDateReads).toBeLessThan(transactions.length * 20);
  });
});
