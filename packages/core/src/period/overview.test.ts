import { describe, expect, it } from "vitest";
import { ledger, spend } from "../budget/fixtures.ts";
import type { NetWorthPoint } from "../domain.ts";
import { account, category, line, tx } from "../insights/testkit.ts";
import { OVERVIEW_RECENT, overviewStrip, recentTransactions } from "./overview.ts";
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

describe("overviewStrip", () => {
  it("fills every cell for the current month", () => {
    const strip = overviewStrip(snapshot, month, TODAY, points);
    expect(strip.planLeftCents).toBe(7000);
    expect(strip.billsLeftCents).toBe(0);
    expect(strip.daysLeft).toBe(19);
    expect(strip.netWorthCents).toBe(70_000);
  });

  it("measures the net worth change from the last day of the previous month", () => {
    expect(overviewStrip(snapshot, month, TODAY, points).netWorthChangeCents).toBe(10_000);
  });

  it("has no change when history starts after the month began", () => {
    const late = points.slice(2);
    expect(overviewStrip(snapshot, month, TODAY, late).netWorthChangeCents).toBeNull();
    expect(overviewStrip(snapshot, month, TODAY, []).netWorthChangeCents).toBeNull();
  });

  it("uses the last point on or before the month end when the day itself is missing", () => {
    const gap = [{ date: "2026-11-20", assetsCents: 50_000, liabilitiesCents: 0 }];
    expect(overviewStrip(snapshot, month, TODAY, gap).netWorthChangeCents).toBe(20_000);
  });

  it("drops Plan left when the plan is 0", () => {
    const none = ledger({ ...snapshot, budget: [] });
    expect(overviewStrip(none, month, TODAY, points).planLeftCents).toBeNull();
  });

  it("goes negative when flexible spent is over the plan", () => {
    const over = ledger({ ...snapshot, transactions: [spend("big", "2026-12-03", 15_000)] });
    expect(overviewStrip(over, month, TODAY, points).planLeftCents).toBe(-5000);
  });

  it("grows Plan left past the plan when refunds make flexible spent negative", () => {
    const refund = ledger({
      ...snapshot,
      transactions: [tx({ id: "r", date: "2026-12-03", amountCents: 4000, categoryId: "dining" })],
    });
    expect(overviewStrip(refund, month, TODAY, points).planLeftCents).toBe(14_000);
  });

  it("shows the final Plan left for a past month and hides Bills left and Days left", () => {
    const past = ledger({
      ...snapshot,
      transactions: [spend("n1", "2026-11-04", 5000)],
      budget: [line({ categoryId: "dining", month: "2026-11", plannedCents: 8000 })],
    });
    const strip = overviewStrip(past, periodOf("month", "2026-11-15"), TODAY, points);
    expect(strip.planLeftCents).toBe(3000);
    expect(strip.billsLeftCents).toBeNull();
    expect(strip.daysLeft).toBeNull();
  });

  it("shows Bills left but not Days left for an upcoming month", () => {
    const next = periodOf("month", "2027-01-15");
    const strip = overviewStrip(snapshot, next, TODAY, points);
    expect(strip.billsLeftCents).toBe(0);
    expect(strip.daysLeft).toBeNull();
  });

  it("keeps only Net worth and To review outside Month", () => {
    for (const kind of ["day", "week", "year"] as const) {
      const strip = overviewStrip(snapshot, periodOf(kind, TODAY), TODAY, points);
      expect(strip.planLeftCents).toBeNull();
      expect(strip.billsLeftCents).toBeNull();
      expect(strip.daysLeft).toBeNull();
      expect(strip.netWorthCents).toBe(70_000);
    }
  });

  it("hides To review at 0, counts it, and caps the label at 99+", () => {
    expect(overviewStrip(snapshot, month, TODAY, points)).toMatchObject({
      reviewCount: 0,
      reviewLabel: null,
    });
    const rows = (n: number) =>
      Array.from({ length: n }, (_, i) =>
        tx({ id: `u${i}`, date: "2026-12-02", amountCents: -500 - i, reviewed: false }),
      );
    const label = (n: number) =>
      overviewStrip(ledger({ transactions: rows(n) }), month, TODAY, []).reviewLabel;
    expect(label(1)).toBe("1");
    expect(label(99)).toBe("99");
    expect(label(100)).toBe("99+");
  });
});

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
