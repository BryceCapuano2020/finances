import { describe, expect, it } from "vitest";
import { ledger, spend } from "../budget/fixtures.ts";
import type { NetWorthPoint } from "../domain.ts";
import { account, category, line, tx } from "../insights/testkit.ts";
import { OVERVIEW_RECENT, recentTransactions } from "./overview.ts";
import { periodOf } from "./period.ts";

const TODAY = "2026-12-12";
const month = periodOf("month", TODAY);

const snapshot = ledger({
  accounts: [
    account({ id: "a1", balanceCents: 50_000 }),
    account({ id: "a2", balanceCents: 20_000 }),
    account({ id: "old", balanceCents: 99_000, closedOn: "2026-06-01" }),
  ],
  categories: [category({ id: "dining", variability: "flexible" })],
  transactions: [spend("s1", "2026-12-02", 3000)],
  budget: [line({ categoryId: "dining", plannedCents: 10_000 })],
});
const points: NetWorthPoint[] = [
  { date: "2026-11-29", assetsCents: 60_000, liabilitiesCents: 0 },
  { date: "2026-11-30", assetsCents: 80_000, liabilitiesCents: -20_000 },
  { date: "2026-12-05", assetsCents: 75_000, liabilitiesCents: 0 },
];

describe("recentTransactions", () => {
  const rows = (n: number) =>
    Array.from({ length: n }, (_, i) =>
      tx({
        id: `t${String(i).padStart(2, "0")}`,
        date: `2026-12-${String(i + 1).padStart(2, "0")}`,
      }),
    );
  const recent = (snap: ReturnType<typeof ledger>, period = month) =>
    recentTransactions(snap, period, TODAY).map((t) => t.id);

  it("returns the latest 8, newest first", () => {
    expect(OVERVIEW_RECENT).toBe(8);
    expect(recent(ledger({ transactions: rows(11) }))).toEqual([
      "t10",
      "t09",
      "t08",
      "t07",
      "t06",
      "t05",
      "t04",
      "t03",
    ]);
  });

  it("returns fewer when there are fewer", () => {
    expect(recent(ledger({ transactions: rows(3) }))).toEqual(["t02", "t01", "t00"]);
    expect(recent(ledger({}))).toEqual([]);
  });

  it("stays inside the displayed period", () => {
    const outside = [tx({ id: "nov", date: "2026-11-30" }), tx({ id: "dec", date: "2026-12-01" })];
    expect(recent(ledger({ transactions: outside }))).toEqual(["dec"]);
    expect(recent(ledger({ transactions: outside }), periodOf("month", "2026-11-10"))).toEqual([
      "nov",
    ]);
  });

  it("dates a pending row today and sorts it first", () => {
    const snap = ledger({
      transactions: [
        tx({ id: "posted", date: "2026-12-11" }),
        tx({ id: "pend", date: "2026-12-10", pending: true, amountCents: -777 }),
      ],
    });
    const [first] = recentTransactions(snap, month, TODAY);
    expect(first).toMatchObject({ id: "pend", date: TODAY, pending: true });
    expect(recent(snap)).toEqual(["pend", "posted"]);
  });

  it("leaves out a pending row once its posted twin is in", () => {
    const snap = ledger({
      transactions: [
        tx({ id: "pend", date: "2026-12-11", pending: true, amountCents: -500 }),
        tx({ id: "post", date: "2026-12-11", amountCents: -500 }),
      ],
    });
    expect(recent(snap)).toEqual(["post"]);
  });

  it("keeps transfers and income, and leaves out hidden rows", () => {
    const snap = ledger({
      transactions: [
        tx({ id: "xfer", date: "2026-12-04", categoryId: "moves" }),
        tx({ id: "pay", date: "2026-12-03", categoryId: "pay", amountCents: 500_000 }),
        tx({ id: "hid", date: "2026-12-05", countAsSpending: false }),
      ],
    });
    expect(recent(snap)).toEqual(["xfer", "pay"]);
  });

  it("breaks same-day ties by id, newest id first, so the order is stable", () => {
    const snap = ledger({
      transactions: [
        tx({ id: "a", date: "2026-12-04" }),
        tx({ id: "c", date: "2026-12-04" }),
        tx({ id: "b", date: "2026-12-04" }),
      ],
    });
    expect(recent(snap)).toEqual(["c", "b", "a"]);
  });
});
