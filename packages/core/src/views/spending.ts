import { type CalendarDay, calendarMonth } from "../budget/calendar.ts";
import { roundedToDollars } from "../budget/round.ts";
import { countedSpending, UNCATEGORIZED } from "../budget/spend.ts";
import type { IsoDate, IsoMonth, Snapshot } from "../domain.ts";
import { shownCents, sumCents, totalShownCents, type ViewOptions } from "./rounding.ts";

export interface BreakdownRowView {
  categoryId: string | null;
  name: string;
  spentCents: number;
}

export interface BreakdownView {
  rows: BreakdownRowView[];
  totalCents: number;
}

export const monthBreakdown = (
  snapshot: Snapshot,
  month: IsoMonth,
  { whole = true }: ViewOptions = {},
): BreakdownView => {
  const names = new Map(snapshot.categories.map((c) => [c.id, c.name]));
  const byCategory = new Map<string | null, number>();
  for (const t of countedSpending(snapshot, month, true)) {
    const id = names.has(t.categoryId ?? "") ? t.categoryId : null;
    byCategory.set(id, (byCategory.get(id) ?? 0) - t.amountCents);
  }
  const entries = [...byCategory].sort((a, b) => b[1] - a[1]);
  return {
    rows: entries.map(([categoryId, cents]) => ({
      categoryId,
      name: categoryId === null ? UNCATEGORIZED : (names.get(categoryId) ?? categoryId),
      spentCents: shownCents(cents, whole),
    })),
    totalCents: totalShownCents(
      entries.map(([, cents]) => cents),
      whole,
    ),
  };
};

export interface CalendarDayView extends CalendarDay {
  futureBillCents: number;
}

export interface CalendarView {
  days: CalendarDayView[];
  totalCents: number;
  futureBillCents: number;
}

const daySplit = (exact: number[], whole: boolean): number[] => {
  if (!whole) return exact;
  const total = sumCents(exact);
  const split = roundedToDollars(exact.map((c) => (total < 0 ? -c : c)));
  return total < 0 ? split.map((c) => -c) : split;
};

export const calendarView = (
  snapshot: Snapshot,
  month: IsoMonth,
  today: IsoDate,
  { whole = true }: ViewOptions = {},
): CalendarView => {
  const grid = calendarMonth(snapshot, month, today);
  const inMonth = grid.filter((d) => d.inMonth);
  const split = daySplit(
    inMonth.map((d) => d.spentCents),
    whole,
  );
  const shown = new Map(inMonth.map((d, i) => [d.date, split[i] ?? 0]));
  const days = grid.map((d): CalendarDayView => {
    const future = d.bills.filter((b) => !b.paid).reduce((t, b) => t + b.amountCents, 0);
    return {
      ...d,
      spentCents: d.inMonth ? (shown.get(d.date) ?? 0) : 0,
      futureBillCents: shownCents(future, whole),
    };
  });
  const future = inMonth.flatMap((d) => d.bills.filter((b) => !b.paid)).map((b) => b.amountCents);
  return {
    days,
    totalCents: totalShownCents(
      inMonth.map((d) => d.spentCents),
      whole,
    ),
    futureBillCents: totalShownCents(future, whole),
  };
};
