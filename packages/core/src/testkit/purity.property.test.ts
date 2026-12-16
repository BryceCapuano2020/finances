import { describe, expect, it } from "vitest";
import { categoryMonthly, categoryPace } from "../budget/category-view.ts";
import { budgetFor } from "../budget/for-month.ts";
import { breakdownView, heroFigures } from "../budget/hero.ts";
import { monthEnd } from "../dates.ts";
import type { Snapshot } from "../domain.ts";
import { headlineFigures } from "../figures/headline.ts";
import { countedTransactions } from "../flows/counted.ts";
import { netTransactions } from "../flows/net.ts";
import { yearStrip } from "../period/strip.ts";
import { billsView } from "../views/bills.ts";
import { cashFlowViews } from "../views/cash-flow.ts";
import { planView } from "../views/plan.ts";
import { calendarView } from "../views/spending.ts";
import { deepFreeze, holds, snapshotArb } from "./snapshot.ts";

type Figure = (snapshot: Snapshot, month: string, today: string) => unknown;

const FIGURES: [string, Figure][] = [
  ["netTransactions", (s) => netTransactions(s)],
  ["countedTransactions", (s) => countedTransactions(s, true)],
  ["budgetFor", (s, m) => budgetFor(s, m)],
  ["breakdownView", (s, m) => breakdownView(s, `${m}-01`, monthEnd(m))],
  ["heroFigures", (s, m, t) => heroFigures(s, m, t)],
  ["calendarView", (s, m, t) => calendarView(s, m, t)],
  ["cashFlowViews", (s, m, t) => cashFlowViews(s, `${m}-01`, monthEnd(m), t)],
  ["planView", (s, m, t) => planView(s, m, { today: t, averages: true })],
  ["billsView", (s, m, t) => billsView(s, m, t)],
  ["categoryPace", (s, m, t) => categoryPace(s, "food", m, t)],
  ["categoryMonthly", (s, m) => categoryMonthly(s, "fun", m)],
  ["yearStrip", (s, m, t) => yearStrip(s, Number(m.slice(0, 4)), t)],
  ["headlineFigures", (s, _, t) => headlineFigures(s, t)],
];

describe("figure functions", () => {
  it.each(FIGURES)(
    "%s gives the same output for the same input and never changes it",
    (_, figure) => {
      holds(
        snapshotArb,
        ({ snapshot, month, today }) => {
          const before = structuredClone(snapshot);
          const frozen = deepFreeze(structuredClone(snapshot));
          expect(figure(frozen, month, today)).toEqual(figure(frozen, month, today));
          expect(frozen).toEqual(before);
        },
        200,
      );
    },
  );
});
