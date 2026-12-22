import { addDays, addMonths, monthEnd, monthOf } from "../dates.ts";
import type { BudgetSettings, IsoDate, SinkingFund, Snapshot } from "../domain.ts";
import { expenseTransactions, spentCents } from "./spend.ts";
import { sum } from "./stats.ts";

export interface SinkingFundPlan {
  categoryId: string;
  targetCents: number;
  savedCents: number;
  nextDueDate: IsoDate;
  monthlySetAsideCents: number;
}

const shiftYears = (date: IsoDate, years: number): IsoDate => {
  const month = addMonths(monthOf(date), years * 12);
  const last = monthEnd(month);
  return `${month}-${Math.min(Number(date.slice(8, 10)), Number(last.slice(8, 10)))
    .toString()
    .padStart(2, "0")}`;
};

export const nextDue = (dueDate: IsoDate, today: IsoDate): IsoDate => {
  let due = dueDate;
  while (due < today) due = shiftYears(due, 1);
  return due;
};

/** How early a premium may be billed, and how much of the target it must cover. */
const EARLY_DAYS = 31;
const PAID_SHARE = 0.75;

/** The next date to save for. A charge near the target just before a date pays that one. */
const openDue = (snapshot: Snapshot, fund: SinkingFund, today: IsoDate): IsoDate => {
  const due = nextDue(fund.dueDate, today);
  const from = addDays(due, -EARLY_DAYS);
  const charged = expenseTransactions(snapshot).filter(
    (t) => t.categoryId === fund.categoryId && t.date >= from && t.date <= today,
  );
  const paid = fund.targetCents > 0 && spentCents(charged) >= fund.targetCents * PAID_SHARE;
  return paid ? shiftYears(due, 1) : due;
};

const monthsBetween = (from: IsoDate, to: IsoDate): number =>
  (Number(to.slice(0, 4)) - Number(from.slice(0, 4))) * 12 +
  Number(to.slice(5, 7)) -
  Number(from.slice(5, 7));

const savedToward = (
  snapshot: Snapshot,
  fund: SinkingFund,
  since: IsoDate,
  today: IsoDate,
): number => {
  const first = monthOf(since);
  const last = monthOf(today);
  const planned = snapshot.budget.filter(
    (l) => l.categoryId === fund.categoryId && l.month > first && l.month <= last,
  );
  const spent = expenseTransactions(snapshot).filter(
    (t) => t.categoryId === fund.categoryId && monthOf(t.date) > first && monthOf(t.date) <= last,
  );
  return sum(planned.map((l) => l.plannedCents)) - spentCents(spent);
};

export const sinkingFunds = (
  snapshot: Snapshot,
  today: IsoDate,
  settings: BudgetSettings,
): SinkingFundPlan[] =>
  settings.sinkingFunds.map((fund) => {
    const nextDueDate = openDue(snapshot, fund, today);
    const savedCents = Math.max(0, savedToward(snapshot, fund, shiftYears(nextDueDate, -1), today));
    const months = Math.max(1, monthsBetween(today, nextDueDate));
    const remaining = Math.max(0, fund.targetCents - savedCents);
    return {
      categoryId: fund.categoryId,
      targetCents: fund.targetCents,
      savedCents,
      nextDueDate,
      monthlySetAsideCents: Math.ceil(remaining / months),
    };
  });
