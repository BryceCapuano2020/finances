import { describe, expect, it } from "vitest";
import { DEMO_TODAY, demoSnapshot } from "../demo/index.ts";
import { periodOf } from "../period/period.ts";
import { sumCents } from "../views/rounding.ts";
import { breakdownView } from "./hero.ts";

const demo = demoSnapshot();
const periods = (["week", "month", "year"] as const).flatMap((kind) =>
  [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11].map((back) => {
    const date = new Date(`${DEMO_TODAY}T00:00:00Z`);
    if (kind === "year") date.setUTCFullYear(date.getUTCFullYear() - (back % 3));
    else if (kind === "month") date.setUTCMonth(date.getUTCMonth() - back);
    else date.setUTCDate(date.getUTCDate() - back * 7);
    return periodOf(kind, date.toISOString().slice(0, 10));
  }),
);

describe("breakdownView rows add up to the total over the demo snapshot", () => {
  for (const p of periods) {
    it(`${p.kind} ${p.start}`, () => {
      const view = breakdownView(demo, p.start, p.end);
      expect(sumCents(view.slices.map((s) => s.cents))).toBe(view.totalCents);
      for (const other of view.slices.filter((s) => s.inside)) {
        expect(sumCents(other.inside?.map((s) => s.cents) ?? [])).toBe(other.cents);
      }
    });
  }

  it("year 2026 adds up", () => {
    const year = periodOf("year", "2026-06-01");
    const view = breakdownView(demo, year.start, year.end);
    expect(sumCents(view.slices.map((s) => s.cents))).toBe(view.totalCents);
  });
});
