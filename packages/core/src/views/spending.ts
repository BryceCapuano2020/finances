import { type CalendarDay, calendarMonth } from "../budget/calendar.ts";
import { breakdownView } from "../budget/hero.ts";
import { countedSpending } from "../budget/spend.ts";
import { monthEnd, monthOf } from "../dates.ts";
import type { IsoDate, IsoMonth, Snapshot, Transaction } from "../domain.ts";
import { parentId } from "../splits/index.ts";
import { apportionShown, shownCents, sumCents, type ViewOptions } from "./rounding.ts";

export interface CalendarDayView extends CalendarDay {
  futureBillCents: number;
}

export interface CalendarView {
  days: CalendarDayView[];
  totalCents: number;
  futureBillCents: number;
}

export const calendarView = (
  snapshot: Snapshot,
  month: IsoMonth,
  today: IsoDate,
  { whole = true }: ViewOptions = {},
): CalendarView => {
  const grid = calendarMonth(snapshot, month, today);
  const inMonth = grid.filter((d) => d.inMonth);
  // A day is the sum of its shown rows, the same figure the Transactions list shows for that day.
  const shown = dayTotals(
    snapshot,
    snapshot.transactions.filter((t) => monthOf(t.date) === month),
    { whole },
  ).totals;
  const futureOf = (d: CalendarDay) =>
    d.bills.filter((b) => !b.paid).reduce((t, b) => t + b.amountCents, 0);
  const futureSplit = apportionShown(inMonth.map(futureOf), whole);
  const futureShown = new Map(inMonth.map((d, i) => [d.date, futureSplit[i] ?? 0]));
  const days = grid.map((d): CalendarDayView => {
    return {
      ...d,
      spentCents: d.inMonth ? (shown.get(d.date) ?? 0) : 0,
      futureBillCents: d.inMonth ? (futureShown.get(d.date) ?? 0) : 0,
    };
  });
  return {
    days,
    totalCents: breakdownView(snapshot, `${month}-01`, monthEnd(month), { whole }).totalCents,
    futureBillCents: sumCents(futureSplit),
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

const countedInCategories = (
  snapshot: Snapshot,
  months: Iterable<IsoMonth>,
  categoryIds: readonly string[],
): Map<string, number> => {
  const wanted = new Set(categoryIds);
  const amounts = new Map<string, number>();
  for (const [id, lines] of countedLinesByParent(snapshot, months)) {
    const inside = lines.filter((l) => wanted.has(l.categoryId ?? ""));
    if (inside.length) amounts.set(id, sumCents(inside.map((l) => l.amountCents)));
  }
  return amounts;
};

/**
 * Counted spending across listed rows, from the same lines as the category headings. With
 * categories, only the lines filed in them count, so a split adds its own part.
 */
export const listedSpentCents = (
  snapshot: Snapshot,
  rows: readonly Pick<Transaction, "id" | "date">[],
  categoryIds?: readonly string[],
): number => {
  const lines = countedLinesByParent(
    snapshot,
    rows.map((t) => monthOf(t.date)),
  );
  const wanted = categoryIds?.length ? new Set(categoryIds) : undefined;
  const counted = rows.flatMap((t) => lines.get(t.id) ?? []);
  return (
    0 -
    sumCents(
      counted.filter((l) => !wanted || wanted.has(l.categoryId ?? "")).map((l) => l.amountCents),
    )
  );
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
  { whole = true, categoryIds }: ViewOptions & { categoryIds?: readonly string[] | undefined } = {},
): DayTotals => {
  const months = rows.map((t) => monthOf(t.date));
  const amounts = categoryIds?.length
    ? countedInCategories(snapshot, months, categoryIds)
    : countedByParent(snapshot, months);
  const shown: DayTotals = { totals: new Map(), rows: new Map(), partial: new Set() };
  const days = new Map<IsoDate, ListedRow[]>();
  for (const t of rows) if (amounts.has(t.id)) days.set(t.date, [...(days.get(t.date) ?? []), t]);
  for (const [date, counted] of days) {
    // A row always shows its own rounded amount, and the day is the sum of the rows shown.
    const rowCents = counted.map((t) => shownCents(-(amounts.get(t.id) ?? 0), whole));
    counted.forEach((t, i) => {
      shown.rows.set(t.id, 0 - (rowCents[i] ?? 0));
      if ((amounts.get(t.id) ?? 0) !== t.amountCents) shown.partial.add(t.id);
    });
    shown.totals.set(date, sumCents(rowCents));
  }
  return shown;
};

export const countTransactions = (
  transactions: { categoryId: string | null }[],
): Map<string, number> => {
  const counts = new Map<string, number>();
  for (const t of transactions)
    if (t.categoryId) counts.set(t.categoryId, (counts.get(t.categoryId) ?? 0) + 1);
  return counts;
};
