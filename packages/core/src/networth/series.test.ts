import { describe, expect, it } from "vitest";
import type { DatedBalance } from "../domain.ts";
import { account, tx } from "../insights/testkit.ts";
import { netWorthSeries } from "./index.ts";

const bal = (accountId: string, date: string, balanceCents: number): DatedBalance => ({
  accountId,
  date,
  balanceCents,
});

const point = (date: string, assetsCents: number, liabilitiesCents = 0, investmentsCents = 0) => ({
  date,
  cashCents: assetsCents - investmentsCents,
  investmentsCents,
  otherCents: 0,
  assetsCents,
  liabilitiesCents,
});

const raw = { backfill: false };
const filled = { backfill: true };

describe("netWorthSeries raw mode", () => {
  it("returns nothing without balances", () => {
    const input = { accounts: [account({ id: "a" })], balances: [], transactions: [] };
    expect(netWorthSeries(input, "2026-01-01", "2026-01-31", raw)).toEqual([]);
  });

  it("emits points at balance changes and at the end, none before history", () => {
    const input = {
      accounts: [account({ id: "a" })],
      balances: [bal("a", "2026-01-05", 1000), bal("a", "2026-01-10", 2000)],
      transactions: [],
    };
    expect(netWorthSeries(input, "2026-01-01", "2026-01-15", raw)).toEqual([
      point("2026-01-05", 1000),
      point("2026-01-10", 2000),
      point("2026-01-15", 2000),
    ]);
  });

  it("emits a point at from when it is inside the history and carries balances", () => {
    const input = {
      accounts: [account({ id: "a" })],
      balances: [bal("a", "2026-01-05", 1000), bal("a", "2026-01-10", 2000)],
      transactions: [],
    };
    expect(netWorthSeries(input, "2026-01-07", "2026-01-12", raw)).toEqual([
      point("2026-01-07", 1000),
      point("2026-01-10", 2000),
      point("2026-01-12", 2000),
    ]);
  });

  it("splits assets and liabilities by sign", () => {
    const input = {
      accounts: [account({ id: "a" }), account({ id: "c", type: "credit" })],
      balances: [bal("a", "2026-01-05", 1000), bal("c", "2026-01-05", -400)],
      transactions: [],
    };
    expect(netWorthSeries(input, "2026-01-05", "2026-01-05", raw)).toEqual([
      point("2026-01-05", 1000, -400),
    ]);
  });

  it("keeps a disconnected account flat", () => {
    const input = {
      accounts: [account({ id: "a" }), account({ id: "b" })],
      balances: [
        bal("a", "2026-01-01", 500),
        bal("b", "2026-01-01", 100),
        bal("b", "2026-01-20", 300),
      ],
      transactions: [],
    };
    expect(netWorthSeries(input, "2026-01-01", "2026-01-31", raw).at(-1)).toEqual(
      point("2026-01-31", 800),
    );
  });

  it("counts an account up to closedOn, exclusive", () => {
    const input = {
      accounts: [account({ id: "a", closedOn: "2026-01-10" }), account({ id: "b" })],
      balances: [bal("a", "2026-01-01", 500), bal("b", "2026-01-01", 100)],
      transactions: [],
    };
    expect(netWorthSeries(input, "2026-01-01", "2026-01-15", raw)).toEqual([
      point("2026-01-01", 600),
      point("2026-01-10", 100),
      point("2026-01-15", 100),
    ]);
  });

  it("switches sources on the close date with no gap and no double count", () => {
    const input = {
      accounts: [
        account({ id: "m", source: "monarch", closedOn: "2026-06-10" }),
        account({ id: "p", source: "manual" }),
      ],
      balances: [
        bal("m", "2026-06-01", 1000),
        bal("m", "2026-06-09", 1000),
        bal("p", "2026-06-10", 1100),
      ],
      transactions: [],
    };
    expect(netWorthSeries(input, "2026-06-01", "2026-06-12", raw)).toEqual([
      point("2026-06-01", 1000),
      point("2026-06-09", 1000),
      point("2026-06-10", 1100),
      point("2026-06-12", 1100),
    ]);
  });
});

describe("netWorthSeries backfill", () => {
  const checking = account({ id: "chk", type: "cash" });
  const checkingBalances = [bal("chk", "2026-12-10", 5000)];
  const checkingTxs = [
    tx({ id: "t1", accountId: "chk", date: "2026-12-05", amountCents: 1000 }),
    tx({ id: "t2", accountId: "chk", date: "2026-12-08", amountCents: -300 }),
    tx({ id: "t3", accountId: "chk", date: "2026-12-10", amountCents: -200 }),
  ];

  it("rebuilds a checking account exactly from its transactions", () => {
    const input = { accounts: [checking], balances: checkingBalances, transactions: checkingTxs };
    expect(netWorthSeries(input, "2026-12-01", "2026-12-12", filled)).toEqual([
      point("2026-12-01", 4500),
      point("2026-12-05", 5500),
      point("2026-12-08", 5200),
      point("2026-12-10", 5000),
      point("2026-12-12", 5000),
    ]);
  });

  it("does nothing in raw mode", () => {
    const input = { accounts: [checking], balances: checkingBalances, transactions: checkingTxs };
    expect(netWorthSeries(input, "2026-12-01", "2026-12-12", raw)).toEqual([
      point("2026-12-10", 5000),
      point("2026-12-12", 5000),
    ]);
  });

  it("ignores pending transactions", () => {
    const input = {
      accounts: [checking],
      balances: checkingBalances,
      transactions: [
        tx({ id: "p", accountId: "chk", date: "2026-12-08", amountCents: -300, pending: true }),
      ],
    };
    expect(netWorthSeries(input, "2026-12-01", "2026-12-10", filled)).toEqual([
      point("2026-12-01", 5000),
      point("2026-12-10", 5000),
    ]);
  });

  it("walks a credit card more negative with purchases", () => {
    const card = account({ id: "card", type: "credit" });
    const input = {
      accounts: [card],
      balances: [bal("card", "2026-12-10", -5000)],
      transactions: [
        tx({ id: "a", accountId: "card", date: "2026-12-08", amountCents: -300 }),
        tx({ id: "b", accountId: "card", date: "2026-12-10", amountCents: -200 }),
      ],
    };
    expect(netWorthSeries(input, "2026-12-07", "2026-12-10", filled)).toEqual([
      point("2026-12-07", 0, -4500),
      point("2026-12-08", 0, -4800),
      point("2026-12-10", 0, -5000),
    ]);
  });

  it("carries an investment account flat", () => {
    const input = {
      accounts: [account({ id: "inv", type: "investment" })],
      balances: [bal("inv", "2026-12-10", 8000)],
      transactions: [tx({ id: "x", accountId: "inv", date: "2026-12-05", amountCents: -999 })],
    };
    expect(netWorthSeries(input, "2026-12-01", "2026-12-12", filled)).toEqual([
      point("2026-12-01", 8000, 0, 8000),
      point("2026-12-10", 8000, 0, 8000),
      point("2026-12-12", 8000, 0, 8000),
    ]);
  });

  it("does not backfill while a monarch account is open", () => {
    const input = {
      accounts: [account({ id: "m", source: "monarch" }), checking],
      balances: [bal("m", "2026-12-01", 100), ...checkingBalances],
      transactions: checkingTxs,
    };
    expect(netWorthSeries(input, "2026-12-01", "2026-12-12", filled)).toEqual([
      point("2026-12-01", 100),
      point("2026-12-10", 5100),
      point("2026-12-12", 5100),
    ]);
  });

  it("stops backfilling at the switch date", () => {
    const input = {
      accounts: [account({ id: "m", source: "monarch", closedOn: "2026-12-06" }), checking],
      balances: [bal("m", "2026-12-01", 100), ...checkingBalances],
      transactions: checkingTxs,
    };
    expect(netWorthSeries(input, "2026-12-01", "2026-12-12", filled)).toEqual([
      point("2026-12-01", 100),
      point("2026-12-06", 5500),
      point("2026-12-08", 5200),
      point("2026-12-10", 5000),
      point("2026-12-12", 5000),
    ]);
  });

  it("never backfills a closed account", () => {
    const input = {
      accounts: [account({ id: "old", closedOn: "2026-12-11" })],
      balances: [bal("old", "2026-12-10", 700)],
      transactions: [tx({ id: "t", accountId: "old", date: "2026-12-05", amountCents: 50 })],
    };
    expect(netWorthSeries(input, "2026-12-01", "2026-12-12", filled)).toEqual([
      point("2026-12-10", 700),
      point("2026-12-11", 0),
      point("2026-12-12", 0),
    ]);
  });
});

describe("netWorthSeries live end point", () => {
  const input = {
    accounts: [
      account({ id: "a", balanceCents: 2500 }),
      account({ id: "c", type: "credit", balanceCents: -400 }),
      account({ id: "old", balanceCents: 9999, closedOn: "2026-01-08" }),
    ],
    balances: [bal("a", "2026-01-05", 1000), bal("c", "2026-01-05", -300)],
    transactions: [],
  };

  it("ends at the live balances of open accounts when the range reaches the latest balance", () => {
    const series = netWorthSeries(input, "2026-01-01", "2026-01-15", { ...raw, liveEnd: true });
    expect(series.at(-1)).toEqual(point("2026-01-15", 2500, -400));
    const last = series.at(-1);
    expect((last?.assetsCents ?? 0) + (last?.liabilitiesCents ?? 0)).toBe(2100);
    expect(series.slice(0, -1)).toEqual([point("2026-01-05", 1000, -300)]);
  });

  it("leaves history alone when the range ends before the latest balance", () => {
    const early = netWorthSeries(input, "2026-01-01", "2026-01-04", { ...raw, liveEnd: true });
    expect(early).toEqual([]);
    const mid = netWorthSeries(
      { ...input, balances: [...input.balances, bal("a", "2026-01-12", 1200)] },
      "2026-01-01",
      "2026-01-10",
      { ...raw, liveEnd: true },
    );
    expect(mid.at(-1)).toEqual(point("2026-01-10", 1000, -300));
  });

  it("keeps raw history when liveEnd is off", () => {
    expect(netWorthSeries(input, "2026-01-01", "2026-01-15", raw).at(-1)).toEqual(
      point("2026-01-15", 1000, -300),
    );
  });
});

describe("netWorthSeries grouping by type", () => {
  const input = {
    accounts: [
      account({ id: "a", balanceCents: -300 }),
      account({ id: "c", type: "credit", balanceCents: 500 }),
      account({ id: "b", type: "investment", balanceCents: 2000 }),
    ],
    balances: [
      bal("a", "2026-01-05", -300),
      bal("c", "2026-01-05", 500),
      bal("b", "2026-01-05", 2000),
    ],
    transactions: [],
  };

  it("puts a credit-balance card in liabilities and an overdrawn checking in assets", () => {
    expect(netWorthSeries(input, "2026-01-05", "2026-01-05", raw)).toEqual([
      point("2026-01-05", 1700, 500, 2000),
    ]);
  });

  it("groups the live end point by type and keeps the total", () => {
    const series = netWorthSeries(input, "2026-01-01", "2026-01-05", { ...raw, liveEnd: true });
    expect(series.at(-1)).toEqual(point("2026-01-05", 1700, 500, 2000));
  });
});
