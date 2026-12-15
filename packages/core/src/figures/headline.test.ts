import { expect, test } from "vitest";
import { addDays } from "../dates.ts";
import { DEMO_TODAY, demoSnapshot } from "../demo/index.ts";
import { headlineFigures } from "./headline.ts";

test("pins the headline figures of the demo month", () => {
  expect(headlineFigures(demoSnapshot(), DEMO_TODAY, addDays(DEMO_TODAY, -365))).toEqual({
    spentCents: -18_935,
    usualCents: 105_279,
    projectedCents: 55_412,
    billsPaidCents: 221_706,
    netWorthCents: 16_778_500,
    savedCents: 129_200,
  });
});

test("leaves hidden and closed accounts out of net worth", () => {
  const snapshot = demoSnapshot();
  const [first, second, ...rest] = snapshot.accounts;
  if (!first || !second) throw new Error("demo needs two accounts");
  const accounts = [{ ...first, hidden: true }, { ...second, closedOn: "2030-01-01" }, ...rest];
  const all = headlineFigures(snapshot, DEMO_TODAY).netWorthCents;
  expect(headlineFigures({ ...snapshot, accounts }, DEMO_TODAY).netWorthCents).toBe(
    all - first.balanceCents - second.balanceCents,
  );
});
