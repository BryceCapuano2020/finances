import type { Category } from "@finances/core";
import { describe, expect, it } from "vitest";
import { breakdownRows } from "./breakdownRows.ts";
import type { BudgetRow } from "./budget.ts";

const row = (id: string, planned: number, spent: number, rollover = 0): BudgetRow => ({
  category: { id, name: id, group: "g" } as Category,
  plannedCents: planned,
  rolloverCents: rollover,
  spentCents: spent,
  availableCents: planned + rollover - spent,
  pct: 0,
  tone: "good",
});

describe("breakdownRows", () => {
  it("orders over, near the limit, then by spend", () => {
    const rows = breakdownRows([
      row("calm", 10000, 2000),
      row("near", 10000, 9000),
      row("over", 10000, 12000),
      row("big", 0, 50000),
    ]);
    expect(rows.map((r) => r.id)).toEqual(["over", "near", "big", "calm"]);
    expect(rows.map((r) => r.tone)).toEqual(["bad", "warn", "plain", "plain"]);
  });
  it("shows spent only when there is no plan and never a negative plan", () => {
    const [unbudgeted, negative] = breakdownRows([row("u", 0, 4000), row("n", -500, 300)]);
    expect(unbudgeted?.capCents).toBeNull();
    expect(unbudgeted?.fillPct).toBeNull();
    expect(negative?.capCents).toBeNull();
  });
  it("drops categories with no plan and no spend", () => {
    expect(breakdownRows([row("none", 0, 0), row("some", 100, 0)]).map((r) => r.id)).toEqual([
      "some",
    ]);
  });
  it("adds rollover to the cap and caps the fill at the full bar", () => {
    const [r] = breakdownRows([row("a", 10000, 15000, 5000)]);
    expect(r?.capCents).toBe(15000);
    expect(r?.fillPct).toBe(1);
    expect(r?.tone).toBe("warn");
  });
});
