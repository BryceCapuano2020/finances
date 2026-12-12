import { monthEnd, monthOf } from "../dates.ts";
import type { IsoDate, IsoMonth, Snapshot, Transaction } from "../domain.ts";
import { bigRefunds } from "../flows/refunds.ts";
import { completeMonthsBefore, expenseTransactions, inMonth } from "./spend.ts";
import { median } from "./stats.ts";

const PACE_MONTHS = 6;

export interface SpendingPace {
  current: number[];
  average: number[];
  deltaCents: number | null;
}

const dayIndex = (date: IsoDate): number => Number(date.slice(8, 10)) - 1;

const daysIn = (month: IsoMonth): number => Number(monthEnd(month).slice(8, 10));

const cumulative = (transactions: Transaction[], length: number): number[] => {
  const daily = new Array<number>(length).fill(0);
  for (const t of transactions)
    daily[dayIndex(t.date)] = (daily[dayIndex(t.date)] ?? 0) - t.amountCents;
  let running = 0;
  return daily.map((cents) => (running += cents));
};

const atDay = (curve: number[], index: number): number =>
  curve[Math.min(index, curve.length - 1)] ?? 0;

const countedIn = (snapshot: Snapshot, expenses: Transaction[], month: IsoMonth): Transaction[] => {
  const held = new Set(bigRefunds(snapshot, month));
  return inMonth(expenses, month).filter((t) => t.countAsSpending !== false && !held.has(t.id));
};

export const spendingPace = (snapshot: Snapshot, today: IsoDate): SpendingPace => {
  const month = monthOf(today);
  const expenses = expenseTransactions(snapshot);
  const length = daysIn(month);
  const current = [
    0,
    ...cumulative(countedIn(snapshot, expenses, month), length).slice(0, dayIndex(today) + 1),
  ];
  const history = completeMonthsBefore(snapshot, month, PACE_MONTHS).map((m) => [
    0,
    ...cumulative(countedIn(snapshot, expenses, m), daysIn(m)),
  ]);
  const average =
    history.length === 0
      ? []
      : Array.from({ length: length + 1 }, (_, i) =>
          median(history.map((curve) => atDay(curve, i))),
        );
  const now = current[current.length - 1] ?? 0;
  const deltaCents = average.length === 0 ? null : now - (average[dayIndex(today) + 1] ?? 0);
  return { current, average, deltaCents };
};
