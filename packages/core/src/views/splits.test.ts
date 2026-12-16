import { describe, expect, it } from "vitest";
import { ledger } from "../budget/fixtures.ts";
import { breakdownView } from "../budget/hero.ts";
import { account, category, line, tx } from "../insights/testkit.ts";
import { cashFlowViews } from "./cash-flow.ts";
import { planView } from "./plan.ts";
import { calendarView } from "./spending.ts";

const split = tx({
  id: "s",
  date: "2026-12-03",
  accountId: "a1",
  amountCents: -10_000,
  categoryId: "dining",
  splits: [
    { categoryId: "dining", amountCents: -7_000 },
    { categoryId: "gifts", amountCents: -3_000 },
  ],
});

const snapshot = ledger({
  asOf: "2026-12-15",
  accounts: [account({ id: "a1" })],
  categories: [
    category({ id: "dining", variability: "flexible" }),
    category({ id: "gifts", variability: "flexible" }),
  ],
  budget: [
    line({ categoryId: "dining", plannedCents: 50_000 }),
    line({ categoryId: "gifts", plannedCents: 20_000 }),
  ],
  transactions: [split],
});

describe("split lines count in their own categories", () => {
  it("planView", () => {
    const rows = planView(snapshot, "2026-12").sections.flatMap((s) => s.rows);
    const spent = (id: string) => rows.find((r) => r.id === id)?.spentCents;
    expect([spent("dining"), spent("gifts")]).toEqual([7_000, 3_000]);
  });

  it("breakdownView", () => {
    const view = breakdownView(snapshot, "2026-12-01", "2026-12-31");
    expect(view.slices.map((s) => [s.categoryId, s.cents])).toEqual([
      ["dining", 7_000],
      ["gifts", 3_000],
    ]);
    expect(view.totalCents).toBe(10_000);
  });

  it("calendarView", () => {
    const view = calendarView(snapshot, "2026-12", "2026-12-15");
    expect(view.days.find((d) => d.date === "2026-12-03")?.spentCents).toBe(10_000);
    expect(view.totalCents).toBe(10_000);
  });

  it("cashFlowViews", () => {
    const { soFar } = cashFlowViews(snapshot, "2026-12-01", "2026-12-31", "2026-12-15");
    const value = (id: string) => soFar.nodes.find((n) => n.id === `cat:${id}`)?.valueCents;
    expect([value("dining"), value("gifts")]).toEqual([7_000, 3_000]);
  });
});
