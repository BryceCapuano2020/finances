import { billAmountsDue, billsScheduled } from "../budget/calendar.ts";
import { liveEntries } from "../budget/dues.ts";
import { completeMonthsBefore, expenseTransactions, inMonth, spentCents } from "../budget/spend.ts";
import { median, roundTo, sum } from "../budget/stats.ts";
import type { BudgetLine, Category, IsoMonth, Snapshot } from "../domain.ts";
import { owedFrom } from "../schedule/index.ts";
import { shownCents, sumCents } from "../views/rounding.ts";

const FLEX_MONTHS = 6;
const YEAR_MONTHS = 12;
const SMALL_LIMIT_CENTS = 10_000;
const SMALL_STEP_CENTS = 500;
const LARGE_STEP_CENTS = 1_000;

const roundPlan = (cents: number): number =>
  roundTo(cents, cents < SMALL_LIMIT_CENTS ? SMALL_STEP_CENTS : LARGE_STEP_CENTS);

const latestAmount = (
  snapshot: Snapshot,
  month: IsoMonth,
  categoryId: string,
): number | undefined => {
  const latest = liveEntries(snapshot, month)
    .filter((e) => e.categoryId === categoryId && e.kind !== "paycheck")
    .sort((a, b) => owedFrom(a).localeCompare(owedFrom(b)))
    .at(-1);
  return latest && Math.abs(latest.amountCents);
};

export const autoBudget = (snapshot: Snapshot, month: IsoMonth): BudgetLine[] => {
  const expenses = expenseTransactions(snapshot);
  const flexMonths = completeMonthsBefore(snapshot, month, FLEX_MONTHS);
  const yearMonths = completeMonthsBefore(snapshot, month, YEAR_MONTHS);
  const monthlySpend = (categoryId: string, months: IsoMonth[]): number[] => {
    const own = expenses.filter((t) => t.categoryId === categoryId);
    return months.map((m) => spentCents(inMonth(own, m)));
  };
  const dues = billAmountsDue(snapshot, month, snapshot.asOf);
  const scheduled = billsScheduled(snapshot, month);
  const planFor = (c: Category): number => {
    const due = dues.get(c.id);
    if (due !== undefined) return due;
    if (c.variability === "non_monthly" && scheduled.has(c.id)) return 0;
    if (c.variability === "non_monthly") {
      return roundPlan(sum(monthlySpend(c.id, yearMonths)) / YEAR_MONTHS);
    }
    const typical = median(monthlySpend(c.id, flexMonths));
    if (c.variability === "fixed") {
      const stored = latestAmount(snapshot, month, c.id);
      if (stored !== undefined) return stored;
    }
    return roundPlan(typical);
  };
  const hasHistory = (c: Category): boolean =>
    monthlySpend(c.id, c.variability === "non_monthly" ? yearMonths : flexMonths).some(
      (cents) => cents !== 0,
    );
  return snapshot.categories
    .filter((c) => c.kind === "expense" && hasHistory(c))
    .map((c) => ({ month, categoryId: c.id, plannedCents: planFor(c), rolloverCents: 0 }))
    .filter((l) => l.plannedCents > 0);
};

export const suggestBudget = (typed: BudgetLine[], suggested: BudgetLine[]): BudgetLine[] => {
  const planned = new Set(typed.map((l) => l.categoryId));
  return suggested
    .filter((l) => !planned.has(l.categoryId))
    .map((l) => ({ ...l, plannedCents: shownCents(l.plannedCents) }));
};

export const plannedTotalCents = (...lists: BudgetLine[][]): number =>
  sumCents(lists.flat().map((l) => l.plannedCents));
