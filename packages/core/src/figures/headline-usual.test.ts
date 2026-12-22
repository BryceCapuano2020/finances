import fc from "fast-check";
import { expect, test } from "vitest";
import { includedFlexible } from "../budget/flexible.ts";
import { addDays } from "../dates.ts";
import { DEMO_TODAY, demoSnapshot } from "../demo/index.ts";
import { comparePeriod } from "../period/compare.ts";
import { periodOf } from "../period/period.ts";
import { cashFlowViews } from "../views/cash-flow.ts";
import { headlineFigures, monthSavingsRate } from "./headline.ts";

test("compares with usual by today, as the Overview chip does, on any day", () => {
  const snapshot = demoSnapshot();
  fc.assert(
    fc.property(fc.integer({ min: 0, max: 120 }), (back) => {
      const today = addDays(DEMO_TODAY, -back);
      const from = addDays(today, -365);
      const chip = comparePeriod(
        includedFlexible(snapshot),
        periodOf("month", today),
        today,
        "usual",
        from,
      );
      const figures = headlineFigures(snapshot, today, from);
      expect(figures.usualCents).toBe(chip.referenceToDateCents);
      expect(figures.driftCents).toBe(chip.deltaCents);
    }),
    { numRuns: 25 },
  );
});

test("gives the savings rate the Cash flow headline gives", () => {
  const snapshot = demoSnapshot();
  const views = cashFlowViews(snapshot, "2026-12-01", "2026-12-31", DEMO_TODAY, { whole: false });
  const percent = views.soFar.headline.ratePercent;
  expect(percent).not.toBeNull();
  expect(monthSavingsRate(snapshot, "2026-12", DEMO_TODAY)).toBe(
    percent === null ? null : percent / 100,
  );
});
