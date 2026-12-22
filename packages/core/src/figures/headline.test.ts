import { expect, test } from "vitest";
import { addDays } from "../dates.ts";
import { DEMO_TODAY, demoSnapshot } from "../demo/index.ts";
import { headlineFigures, headlineSpentCents } from "./headline.ts";

test("pins the headline figures of the demo month", () => {
  expect(headlineFigures(demoSnapshot(), DEMO_TODAY, addDays(DEMO_TODAY, -365))).toEqual({
    spentCents: 57_065,
    usualCents: 30_932,
    usualMonthCents: 105_279,
    driftCents: 26_133,
    projectedCents: 131_412,
    billsPaidCents: 227_206,
    netWorthCents: 16_778_500,
    savedCents: 42_700,
  });
});

test("leaves hidden and closed accounts out of net worth", () => {
  const snapshot = demoSnapshot();
  const [first, second, ...rest] = snapshot.accounts;
  if (!first || !second) throw new Error("demo needs two accounts");
  const accounts = [{ ...first, hidden: true }, { ...second, closedOn: "2026-01-01" }, ...rest];
  const all = headlineFigures(snapshot, DEMO_TODAY).netWorthCents;
  expect(headlineFigures({ ...snapshot, accounts }, DEMO_TODAY).netWorthCents).toBe(
    all - first.balanceCents - second.balanceCents,
  );
});

test("reads a month with a large refund as net money in", () => {
  const snapshot = demoSnapshot();
  const template = snapshot.transactions.find((t) => t.id === "t-return");
  if (!template) throw new Error("demo needs the return");
  const refund = { ...template, id: "t-big-refund", amountCents: 500_000 };
  const figures = headlineFigures(
    { ...snapshot, transactions: [...snapshot.transactions, refund] },
    DEMO_TODAY,
    addDays(DEMO_TODAY, -365),
  );
  expect(figures.spentCents).toBeLessThan(0);
});

test("reads the spent figure alone as the headline does", () => {
  const snapshot = demoSnapshot();
  const template = snapshot.transactions.find((t) => t.id === "t-return");
  if (!template) throw new Error("demo needs the return");
  const refund = { ...template, id: "t-big-refund", amountCents: 500_000 };
  const refunded = { ...snapshot, transactions: [...snapshot.transactions, refund] };
  for (const s of [snapshot, refunded]) {
    expect(headlineSpentCents(s, DEMO_TODAY)).toBe(
      headlineFigures(s, DEMO_TODAY, addDays(DEMO_TODAY, -365)).spentCents,
    );
  }
});
