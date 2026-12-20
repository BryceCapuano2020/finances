import { describe, expect, it } from "vitest";
import { ledger, spend } from "../budget/fixtures.ts";
import type { NetWorthBandPoint } from "../domain.ts";
import { account, category, line, tx } from "../insights/testkit.ts";
import { periodOf } from "../period/period.ts";
import { overviewStrip } from "./overview.ts";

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
const band = (date: string, assets: number, liabilities: number): NetWorthBandPoint => ({
  date,
  assetsCents: assets,
  liabilitiesCents: liabilities,
  cashCents: assets,
  investmentsCents: 0,
  otherCents: 0,
});
const points: NetWorthBandPoint[] = [
  band("2026-11-29", 60_000, 0),
  band("2026-11-30", 80_000, -20_000),
  band("2026-12-05", 70_000, 0),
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

  it("shifts history so its last point equals live balances, like Wealth", () => {
    const stale = [band("2026-11-30", 60_000, 0), band("2026-12-05", 75_000, 0)];
    expect(overviewStrip(snapshot, month, TODAY, stale).netWorthChangeCents).toBe(15_000);
  });

  it("has no change when history starts after the month began", () => {
    const late = points.slice(2);
    expect(overviewStrip(snapshot, month, TODAY, late).netWorthChangeCents).toBeNull();
    expect(overviewStrip(snapshot, month, TODAY, []).netWorthChangeCents).toBeNull();
  });

  it("uses the last point on or before the month end when the day itself is missing", () => {
    const gap = [band("2026-11-20", 50_000, 0), band("2026-12-05", 70_000, 0)];
    expect(overviewStrip(snapshot, month, TODAY, gap).netWorthChangeCents).toBe(20_000);
  });

  it("hides Net worth and its change for a past period", () => {
    for (const kind of ["day", "week", "month"] as const) {
      const strip = overviewStrip(snapshot, periodOf(kind, "2026-11-15"), TODAY, points);
      expect(strip.netWorthCents).toBeNull();
      expect(strip.netWorthChangeCents).toBeNull();
    }
  });

  it("hides Net worth for a past year but keeps it for the year holding today", () => {
    expect(
      overviewStrip(snapshot, periodOf("year", "2025-06-15"), TODAY, points).netWorthCents,
    ).toBeNull();
    expect(overviewStrip(snapshot, periodOf("year", TODAY), TODAY, points).netWorthCents).toBe(
      70_000,
    );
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
