import { describe, expect, it } from "vitest";
import { demoSnapshot } from "../demo/snapshot.ts";
import { DEMO_TODAY } from "../demo/today.ts";
import { cashFlow } from "../flows/cash-flow.ts";
import { categoryAverages, flexibleAverage } from "./averages.ts";
import { projectedSpendCents, rangeAverages, vsAverageCents } from "./figures.ts";
import { heroFigures } from "./hero.ts";

const snapshot = demoSnapshot();
const month = DEMO_TODAY.slice(0, 7);

describe("projectedSpendCents", () => {
  it("is spent so far plus the rest of the month", () => {
    const projected = projectedSpendCents(snapshot, month, DEMO_TODAY);
    const spent = heroFigures(snapshot, month, DEMO_TODAY).spentCents;
    expect(projected).not.toBeNull();
    expect(projected ?? 0).toBeGreaterThan(spent);
  });
  it("is null for a past or an upcoming month", () => {
    expect(projectedSpendCents(snapshot, "2030-11", DEMO_TODAY)).toBeNull();
    expect(projectedSpendCents(snapshot, "2031-01", DEMO_TODAY)).toBeNull();
  });
  it("is what projected cash flow spends", () => {
    const flow = cashFlow(snapshot, `${month}-01`, `${month}-31`, {
      today: DEMO_TODAY,
      projected: true,
    });
    expect(flow.expenseCents).toBe(projectedSpendCents(snapshot, month, DEMO_TODAY));
  });
});

describe("rangeAverages", () => {
  it("matches the per category averages for a whole month", () => {
    const own = new Map(
      categoryAverages(snapshot, month, DEMO_TODAY).map((a) => [a.categoryId, a]),
    );
    const range = rangeAverages(snapshot, `${month}-01`, `${month}-31`, DEMO_TODAY);
    for (const [id, a] of own) {
      expect(range.get(id)?.avgCents ?? 0).toBe(a.avgMonthCents);
      expect(range.get(id)?.toDateCents ?? 0).toBe(a.avgToDateCents);
    }
  });
  it("prorates a week by days, never adds whole months", () => {
    const week = rangeAverages(snapshot, "2030-11-25", "2030-12-01", DEMO_TODAY);
    const nov = categoryAverages(snapshot, "2030-11", DEMO_TODAY);
    const dec = categoryAverages(snapshot, "2030-12", DEMO_TODAY);
    for (const [id, a] of week) {
      const n = nov.find((x) => x.categoryId === id)?.avgMonthCents ?? 0;
      const d = dec.find((x) => x.categoryId === id)?.avgMonthCents ?? 0;
      expect(a.avgCents).toBeLessThanOrEqual(n + d);
      expect(a.avgCents).toBe(Math.round((n * 6) / 30) + Math.round((d * 1) / 31));
    }
  });
  it("feeds the cash flow nodes", () => {
    const flow = cashFlow(snapshot, `${month}-01`, `${month}-31`, { today: DEMO_TODAY });
    const own = categoryAverages(snapshot, month, DEMO_TODAY);
    for (const node of flow.nodes.filter((n) => n.kind === "category")) {
      const a = own.find((x) => x.categoryId === node.categoryId);
      expect(node.avgCents ?? 0).toBe(a?.avgMonthCents ?? 0);
      expect(node.usualCents ?? 0).toBe(a?.avgToDateCents ?? 0);
    }
  });
  it("keeps the flexible total on one definition", () => {
    const flex = flexibleAverage(snapshot, month, DEMO_TODAY);
    expect(flex.monthCents).toBeGreaterThan(0);
  });
});

describe("vsAverageCents", () => {
  it("is positive when spent more than the average, in whole dollars", () => {
    expect(vsAverageCents(21040, 7130)).toBe(13900);
    expect(vsAverageCents(-72500, 25900)).toBe(-98400);
    expect(vsAverageCents(100, 100)).toBe(0);
  });
});
