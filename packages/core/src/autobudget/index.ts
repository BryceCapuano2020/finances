import { billAmountsDue, billsScheduled } from "../budget/calendar.ts";
import { completeMonthsBefore, expenseTransactions, inMonth, spentCents } from "../budget/spend.ts";
import { median, roundTo, sum } from "../budget/stats.ts";
import type { BudgetLine, Category, IsoMonth, RecurringStream, Snapshot } from "../domain.ts";
import { liveStreams } from "../recurring/live.ts";
import { shownCents, sumCents } from "../views/rounding.ts";

const FLEX_MONTHS = 6;
const YEAR_MONTHS = 12;
const SMALL_LIMIT_CENTS = 10_000;
const SMALL_STEP_CENTS = 500;
const LARGE_STEP_CENTS = 1_000;

const roundPlan = (cents: number): number =>
  roundTo(cents, cents < SMALL_LIMIT_CENTS ? SMALL_STEP_CENTS : LARGE_STEP_CENTS);

const latestStream = (
  streams: RecurringStream[],
  categoryId: string,
): RecurringStream | undefined =>
  streams
    .filter((s) => s.categoryId === categoryId)
    .sort((a, b) => (a.lastDate ?? "").localeCompare(b.lastDate ?? ""))
    .pop();

export const autoBudget = (snapshot: Snapshot, month: IsoMonth): BudgetLine[] => {
  const expenses = expenseTransactions(snapshot);
  const flexMonths = completeMonthsBefore(snapshot, month, FLEX_MONTHS);
  const yearMonths = completeMonthsBefore(snapshot, month, YEAR_MONTHS);
  const monthlySpend = (categoryId: string, months: IsoMonth[]): number[] => {
    const own = expenses.filter((t) => t.categoryId === categoryId);
    return months.map((m) => spentCents(inMonth(own, m)));
  };
  const dues = billAmountsDue(snapshot, month, snapshot.asOf);
  const scheduled = billsScheduled(snapshot, snapshot.asOf);
  const planFor = (c: Category): number => {
    const due = dues.get(c.id);
    if (due !== undefined) return due;
    if (c.variability === "non_monthly" && scheduled.has(c.id)) return 0;
    if (c.variability === "non_monthly") {
      return roundPlan(sum(monthlySpend(c.id, yearMonths)) / YEAR_MONTHS);
    }
    const typical = median(monthlySpend(c.id, flexMonths));
    if (c.variability === "fixed") {
      const stream = latestStream(liveStreams(snapshot.recurring, snapshot.asOf), c.id);
      if (stream) return Math.abs(stream.amountCents);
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
