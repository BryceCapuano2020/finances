import { describe, expect, it } from "vitest";
import { HALF_YEAR, ledger, monthly, spend } from "../budget/fixtures.ts";
import { category, line } from "../insights/testkit.ts";
import { planView } from "./plan.ts";

const today = "2026-12-15";
const cats = [
  category({ id: "a", variability: "flexible" }),
  category({ id: "b", variability: "flexible" }),
  category({ id: "off", variability: "flexible", disabled: true }),
  category({ id: "ins", variability: "non_monthly" }),
];
const snapshot = ledger({
  asOf: today,
  categories: cats,
  budget: [line({ categoryId: "a", plannedCents: 20000 })],
  transactions: [
    ...monthly("a", HALF_YEAR, Array(6).fill(10050)),
    ...monthly("b", HALF_YEAR, Array(6).fill(10050)),
    ...monthly("off", HALF_YEAR, Array(6).fill(3000)),
    ...monthly("ins", HALF_YEAR, Array(6).fill(5000)),
    spend("a-now", "2026-12-03", 10551, "a"),
    spend("off-now", "2026-12-04", 1000, "off"),
    spend("ins-now", "2026-12-04", 2000, "ins"),
  ],
});
const view = planView(snapshot, "2026-12", { averages: true, today });
const rowOf = (id: string) => view.sections.flatMap((s) => s.rows).find((r) => r.id === id);

describe("planView against the average month", () => {
  it("gives each row its average and a difference from exact cents", () => {
    expect(rowOf("a")).toMatchObject({
      avgMonthCents: 10100,
      avgToDateCents: 10100,
      vsAvgCents: 500,
    });
    expect(rowOf("a")?.spentCents).toBe(10600);
  });

  it("sums a section's spent and averages once from exact cents", () => {
    const flexible = view.sections.find((s) => s.key === "flexible");
    expect(flexible?.avg).toEqual({
      spentCents: 11600,
      avgMonthCents: 23100,
      avgToDateCents: 23100,
    });
  });

  it("adds a Hidden row for disabled flexible categories inside Flexible", () => {
    const flexible = view.sections.find((s) => s.key === "flexible");
    const hidden = flexible?.rows.find((r) => r.id === "hidden");
    expect(hidden).toMatchObject({ hidden: true, spentCents: 1000, avgMonthCents: 3000 });
  });

  it("keeps Non-monthly as its own section with averages", () => {
    expect(view.sections.find((s) => s.key === "non_monthly")?.avg).toMatchObject({
      spentCents: 2000,
      avgMonthCents: 5000,
    });
    expect(view.sections.some((s) => s.key === "unplanned")).toBe(false);
  });

  it("gives the flexible tile the same spent and a one-step difference", () => {
    const flexible = view.sections.find((s) => s.key === "flexible");
    expect(view.flexibleTile?.spentCents).toBe(flexible?.spentCents);
    expect(view.flexibleTile?.vsAvgCents).toBe(-11500);
  });
});

describe("average rows add up", () => {
  it("sum to their section and make Change the difference of the two figures shown", () => {
    for (const section of view.sections) {
      if (!section.avg) continue;
      const sumOf = (pick: (r: (typeof section.rows)[number]) => number | undefined) =>
        section.rows.reduce((total, r) => total + (pick(r) ?? 0), 0);
      expect(sumOf((r) => r.avgMonthCents)).toBe(section.avg.avgMonthCents);
      expect(sumOf((r) => r.avgToDateCents)).toBe(section.avg.avgToDateCents);
      for (const r of section.rows)
        expect(r.vsAvgCents).toBe(r.spentCents - (r.avgToDateCents ?? 0));
    }
  });
});
