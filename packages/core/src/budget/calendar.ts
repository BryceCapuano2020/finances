import { addDays, monthEnd, monthOf } from "../dates.ts";
import type { IsoDate, IsoMonth, Snapshot, Transaction } from "../domain.ts";
import { nextOccurrence } from "../recurring/cadence.ts";
import { countedIn, countedSpending, expenseTransactions, flexOnly, spentCents } from "./spend.ts";

export interface CalendarBill {
  categoryId: string;
  name: string;
  amountCents: number;
  paid: boolean;
}

export interface CalendarDay {
  date: IsoDate;
  inMonth: boolean;
  isToday: boolean;
  isFuture: boolean;
  flexCents: number;
  shade: 0 | 1 | 2 | 3 | 4;
  bills: CalendarBill[];
}

export type Shade = CalendarDay["shade"];

const weekday = (date: IsoDate): number => new Date(`${date}T00:00:00Z`).getUTCDay();

const gridDates = (month: IsoMonth): IsoDate[] => {
  const first = `${month}-01`;
  const last = monthEnd(month);
  const start = addDays(first, -weekday(first));
  const end = addDays(last, 6 - weekday(last));
  const dates: IsoDate[] = [];
  for (let d = start; d <= end; d = addDays(d, 1)) dates.push(d);
  return dates;
};

const byDay = (rows: Transaction[]): Map<IsoDate, Transaction[]> => {
  const days = new Map<IsoDate, Transaction[]>();
  for (const t of rows) days.set(t.date, [...(days.get(t.date) ?? []), t]);
  return days;
};

export const shadeOf = (cents: number, sorted: number[]): Shade => {
  if (cents <= 0 || sorted.length === 0) return 0;
  const cut = (share: number): number => sorted[Math.ceil(sorted.length * share) - 1] ?? 0;
  if (cents <= cut(0.25)) return 1;
  if (cents <= cut(0.5)) return 2;
  if (cents <= cut(0.75)) return 3;
  return 4;
};

const fixedIds = (snapshot: Snapshot): Set<string> =>
  new Set(
    snapshot.categories
      .filter((c) => c.variability === "fixed" || c.variability === "non_monthly")
      .map((c) => c.id),
  );

const paidBills = (snapshot: Snapshot, month: IsoMonth): Map<IsoDate, CalendarBill[]> => {
  const fixed = fixedIds(snapshot);
  const names = new Map(snapshot.categories.map((c) => [c.id, c.name]));
  const rows = countedIn(
    snapshot,
    expenseTransactions(snapshot).filter((t) => fixed.has(t.categoryId ?? "")),
    month,
  );
  const bills = new Map<IsoDate, CalendarBill[]>();
  for (const [date, dayRows] of byDay(rows)) {
    const categories = [...new Set(dayRows.map((t) => t.categoryId ?? ""))];
    const list = categories
      .map((categoryId) => ({
        categoryId,
        name: names.get(categoryId) ?? categoryId,
        amountCents: spentCents(dayRows.filter((t) => (t.categoryId ?? "") === categoryId)),
        paid: true,
      }))
      .filter((b) => b.amountCents !== 0);
    if (list.length > 0) bills.set(date, list);
  }
  return bills;
};

const upcomingBills = (
  snapshot: Snapshot,
  month: IsoMonth,
  today: IsoDate,
): Map<IsoDate, CalendarBill[]> => {
  const bills = new Map<IsoDate, CalendarBill[]>();
  const end = monthEnd(month);
  for (const stream of snapshot.recurring) {
    if (!stream.nextDate || stream.amountCents >= 0) continue;
    for (let due = stream.nextDate; due <= end; due = nextOccurrence(due, stream.cadence)) {
      if (due <= today || monthOf(due) !== month) continue;
      bills.set(due, [
        ...(bills.get(due) ?? []),
        {
          categoryId: stream.categoryId ?? "",
          name: stream.merchant,
          amountCents: -stream.amountCents,
          paid: false,
        },
      ]);
    }
  }
  return bills;
};

export const calendarMonth = (
  snapshot: Snapshot,
  month: IsoMonth,
  today: IsoDate,
): CalendarDay[] => {
  const flex = byDay(countedIn(snapshot, flexOnly(snapshot, expenseTransactions(snapshot)), month));
  const paid = paidBills(snapshot, month);
  const upcoming = upcomingBills(snapshot, month, today);
  const flexByDate = new Map([...flex].map(([date, rows]) => [date, spentCents(rows)]));
  const sorted = [...flexByDate.values()].filter((cents) => cents > 0).sort((a, b) => a - b);
  return gridDates(month).map((date) => {
    const inMonth = monthOf(date) === month;
    const flexCents = inMonth ? (flexByDate.get(date) ?? 0) : 0;
    return {
      date,
      inMonth,
      isToday: date === today,
      isFuture: date > today,
      flexCents,
      shade: shadeOf(flexCents, sorted),
      bills: inMonth ? [...(paid.get(date) ?? []), ...(upcoming.get(date) ?? [])] : [],
    };
  });
};

export const dayTransactions = (snapshot: Snapshot, date: IsoDate): Transaction[] =>
  countedSpending(snapshot, monthOf(date)).filter((t) => t.date === date);

export const billsLeftCents = (snapshot: Snapshot, month: IsoMonth, today: IsoDate): number =>
  [...upcomingBills(snapshot, month, today).values()]
    .flat()
    .reduce((total, bill) => total + bill.amountCents, 0);
