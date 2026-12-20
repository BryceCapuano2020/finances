import { type CalendarDay, calendarMonth } from "../budget/calendar.ts";
import { breakdownView } from "../budget/hero.ts";
import { roundedToDollars } from "../budget/round.ts";
import { countedSpending } from "../budget/spend.ts";
import { monthEnd, monthOf } from "../dates.ts";
import type { IsoDate, IsoMonth, Snapshot, Transaction } from "../domain.ts";
import { parentId } from "../splits/index.ts";
import {
  apportionSigned,
  shownCents,
  sumCents,
  totalShownCents,
  type ViewOptions,
} from "./rounding.ts";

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
    totalCents: breakdownView(snapshot, `${month}-01`, monthEnd(month), {
      whole,
    }).totalCents,
    futureBillCents: totalShownCents(future, whole),
  };
};

const countedCache = new WeakMap<Snapshot, Map<IsoMonth, Transaction[]>>();

const countedIn = (snapshot: Snapshot, month: IsoMonth): Transaction[] => {
  const months = countedCache.get(snapshot) ?? new Map<IsoMonth, Transaction[]>();
  countedCache.set(snapshot, months);
  const known = months.get(month);
  if (known) return known;
  const counted = countedSpending(snapshot, month, true);
  months.set(month, counted);
  return counted;
};

/** Counted spending lines for the months, grouped under the list row they belong to. */
export const countedLinesByParent = (
  snapshot: Snapshot,
  months: Iterable<IsoMonth>,
): Map<string, Transaction[]> => {
  const lines = new Map<string, Transaction[]>();
  for (const month of new Set(months))
    for (const t of countedIn(snapshot, month)) {
      const id = parentId(t.id);
      lines.set(id, [...(lines.get(id) ?? []), t]);
    }
  return lines;
};

export const countedByParent = (
  snapshot: Snapshot,
  months: Iterable<IsoMonth>,
): Map<string, number> => {
  const amounts = new Map<string, number>();
  for (const month of new Set(months)) {
    for (const t of countedIn(snapshot, month)) {
      const id = parentId(t.id);
      amounts.set(id, (amounts.get(id) ?? 0) + t.amountCents);
      if (t.id !== id) amounts.set(t.id, t.amountCents);
    }
  }
  return amounts;
};

export const countedSpentCents = (
  snapshot: Snapshot,
  rowIds: Iterable<string>,
  month: IsoMonth,
): number => {
  const amounts = countedByParent(snapshot, [month]);
  let spent = 0;
  for (const id of rowIds) spent -= amounts.get(id) ?? 0;
  return spent;
};

type ListedRow = Pick<Transaction, "id" | "date" | "amountCents">;

export interface DayTotals {
  totals: Map<IsoDate, number>;
  rows: Map<string, number>;
  partial: Set<string>;
}

export const dayTotals = (
  snapshot: Snapshot,
  rows: readonly ListedRow[],
  { whole = true }: ViewOptions = {},
): DayTotals => {
  const amounts = countedByParent(
    snapshot,
    rows.map((t) => monthOf(t.date)),
  );
  const shown: DayTotals = {
    totals: new Map(),
    rows: new Map(),
    partial: new Set(),
  };
  const days = new Map<IsoDate, ListedRow[]>();
  for (const t of rows) if (amounts.has(t.id)) days.set(t.date, [...(days.get(t.date) ?? []), t]);
  for (const [date, counted] of days) {
    const spent = counted.map((t) => -(amounts.get(t.id) ?? 0));
    const dollars = apportionSigned(spent, whole);
    counted.forEach((t, i) => {
      shown.rows.set(t.id, -(dollars[i] ?? 0) + 0);
      if ((amounts.get(t.id) ?? 0) !== t.amountCents) shown.partial.add(t.id);
    });
    shown.totals.set(date, totalShownCents(spent, whole));
  }
  return shown;
};
