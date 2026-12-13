import { addDays, monthEnd, monthOf } from "../dates.ts";
import type { IsoDate, IsoMonth, Snapshot, Transaction } from "../domain.ts";
import { withoutPostedPending } from "../flows/pending.ts";
import { nextOccurrence } from "../recurring/cadence.ts";
import { liveStreams } from "../recurring/live.ts";
import { countedIn, countedSpending, expenseTransactions, spentCents } from "./spend.ts";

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
  spentCents: number;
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

const SHADE_FLOORS = [1, 2500, 10000, 40000];

export const shadeOf = (cents: number): Shade =>
  SHADE_FLOORS.filter((floor) => cents >= floor).length as Shade;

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
    expenseTransactions(snapshot, true).filter((t) => fixed.has(t.categoryId ?? "")),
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
  for (const stream of liveStreams(snapshot.recurring, today)) {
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
  const spent = byDay(countedSpending(snapshot, month, true));
  const paid = paidBills(snapshot, month);
  const upcoming = upcomingBills(snapshot, month, today);
  const spentByDate = new Map([...spent].map(([date, rows]) => [date, spentCents(rows)]));
  return gridDates(month).map((date) => {
    const inMonth = monthOf(date) === month;
    const cents = inMonth ? (spentByDate.get(date) ?? 0) : 0;
    return {
      date,
      inMonth,
      isToday: date === today,
      isFuture: date > today,
      spentCents: cents,
      shade: shadeOf(cents),
      bills: inMonth ? [...(paid.get(date) ?? []), ...(upcoming.get(date) ?? [])] : [],
    };
  });
};

export const dayTransactions = (snapshot: Snapshot, date: IsoDate): Transaction[] =>
  countedSpending(snapshot, monthOf(date), true).filter((t) => t.date === date);

export const billsLeftCents = (snapshot: Snapshot, month: IsoMonth, today: IsoDate): number =>
  [...upcomingBills(snapshot, month, today).values()]
    .flat()
    .reduce((total, bill) => total + bill.amountCents, 0);

export const upcomingBillCents = (
  snapshot: Snapshot,
  month: IsoMonth,
  today: IsoDate,
): Map<IsoDate, number> =>
  new Map(
    [...upcomingBills(snapshot, month, today)].map(([date, list]) => [
      date,
      list.reduce((total, bill) => total + bill.amountCents, 0),
    ]),
  );

export const billsPaid = (
  snapshot: Snapshot,
  month: IsoMonth,
  today: IsoDate,
): { paidCents: number; totalCents: number } => {
  const paidCents = [...paidBills(snapshot, month)]
    .filter(([date]) => date <= today)
    .flatMap(([, list]) => list)
    .reduce((total, bill) => total + bill.amountCents, 0);
  return { paidCents, totalCents: paidCents + billsLeftCents(snapshot, month, today) };
};

export const withoutBills = (snapshot: Snapshot): Snapshot => {
  const bills = fixedIds(snapshot);
  return {
    ...snapshot,
    transactions: snapshot.transactions.filter((t) => !bills.has(t.categoryId ?? "")),
  };
};

export const otherByDay = (snapshot: Snapshot, month: IsoMonth): Map<IsoDate, Transaction[]> => {
  const counted = new Set(countedSpending(snapshot, month, true).map((t) => t.id));
  return byDay(
    withoutPostedPending(snapshot.transactions)
      .filter((t) => monthOf(t.date) === month && !counted.has(t.id))
      .sort((a, b) => a.date.localeCompare(b.date)),
  );
};

export const movedCents = (rows: Transaction[]): number =>
  rows.filter((t) => t.amountCents < 0).reduce((sum, t) => sum - t.amountCents, 0);
