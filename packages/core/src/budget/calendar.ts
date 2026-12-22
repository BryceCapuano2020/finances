import { addDays, monthEnd, monthOf } from "../dates.ts";
import type { IsoDate, IsoMonth, RecurringStream, Snapshot, Transaction } from "../domain.ts";
import { pairedIds } from "../flows/net.ts";
import { withoutPostedPending } from "../flows/pending.ts";
import { nextOccurrence } from "../recurring/cadence.ts";
import { parentId } from "../splits/index.ts";
import { billIds, billStreams, idsOf } from "./bill-schedule.ts";
import { type BillRow, billRows } from "./bills.ts";
import { unplannedFixedIds } from "./fixed-plan.ts";
import { olderKeeping } from "./older-range.ts";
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

const paidBills = (snapshot: Snapshot, month: IsoMonth): Map<IsoDate, CalendarBill[]> => {
  const unplanned = unplannedFixedIds(snapshot, month);
  const bills = new Set([...billIds(snapshot)].filter((id) => !unplanned.has(id)));
  const names = new Map(snapshot.categories.map((c) => [c.id, c.name]));
  const rows = countedIn(
    expenseTransactions(snapshot, true).filter(
      (t) => bills.has(t.categoryId ?? "") && t.amountCents < 0,
    ),
    month,
  );
  const paid = new Map<IsoDate, CalendarBill[]>();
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
    if (list.length > 0) paid.set(date, list);
  }
  return paid;
};

export interface DueBill extends CalendarBill {
  date: IsoDate;
}

const PER_MONTH = new Set<RecurringStream["cadence"]>(["monthly", "quarterly", "annual"]);

const rowsByMonth = (snapshot: Snapshot, today: IsoDate) => {
  const cache = new Map<IsoMonth, Map<string, BillRow>>();
  return (month: IsoMonth): Map<string, BillRow> => {
    const known = cache.get(month);
    if (known) return known;
    const rows = new Map(billRows(snapshot, month, today).map((r) => [r.categoryId, r]));
    cache.set(month, rows);
    return rows;
  };
};

const lastDueFallback = (stream: RecurringStream): IsoDate | null =>
  stream.cadence === "monthly" && stream.lastDate
    ? nextOccurrence(stream.lastDate, stream.cadence)
    : null;

export const dueBills = (snapshot: Snapshot, today: IsoDate, to: IsoDate): DueBill[] => {
  const ids = billIds(snapshot);
  const rowsOf = rowsByMonth(snapshot, today);
  const counted = new Set<string>();
  const due: DueBill[] = [];
  for (const stream of billStreams(snapshot, today)) {
    const first = stream.nextDate ?? lastDueFallback(stream);
    if (!first || stream.amountCents >= 0 || !ids.has(stream.categoryId ?? "")) continue;
    const categoryId = stream.categoryId ?? "";
    for (let date = first; date <= to; date = nextOccurrence(date, stream.cadence)) {
      const perMonth = PER_MONTH.has(stream.cadence);
      const overdue = perMonth && monthOf(date) === monthOf(today);
      if (date <= today && !overdue) continue;
      if (perMonth) {
        const key = `${categoryId}:${monthOf(date)}`;
        const row = rowsOf(monthOf(date)).get(categoryId);
        if (!row || row.paidCents !== null || counted.has(key)) continue;
        counted.add(key);
        due.push({
          date,
          categoryId,
          name: stream.merchant,
          amountCents: row.planCents,
          paid: false,
        });
        continue;
      }
      due.push({
        date,
        categoryId,
        name: stream.merchant,
        amountCents: -stream.amountCents,
        paid: false,
      });
    }
  }
  return due;
};

export const billAmountsDue = (
  snapshot: Snapshot,
  month: IsoMonth,
  today: IsoDate,
): Map<string, number> => {
  const amounts = new Map<string, number>();
  for (const bill of dueBills(snapshot, today, monthEnd(month)))
    if (monthOf(bill.date) === month)
      amounts.set(bill.categoryId, (amounts.get(bill.categoryId) ?? 0) + bill.amountCents);
  return amounts;
};

export const billsScheduled = (snapshot: Snapshot, today: IsoDate): Set<string> =>
  new Set(billStreams(snapshot, today).map((s) => s.categoryId ?? ""));

const upcomingBills = (
  snapshot: Snapshot,
  month: IsoMonth,
  today: IsoDate,
): Map<IsoDate, CalendarBill[]> => {
  const bills = new Map<IsoDate, CalendarBill[]>();
  for (const { date, ...bill } of dueBills(snapshot, today, monthEnd(month)))
    if (monthOf(date) === month) bills.set(date, [...(bills.get(date) ?? []), bill]);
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

export const daySpentCents = (snapshot: Snapshot, date: IsoDate): number =>
  spentCents(dayTransactions(snapshot, date));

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

const withoutCategories = (snapshot: Snapshot, ids: Set<string>): Snapshot => ({
  ...snapshot,
  ...olderKeeping(snapshot, (id) => !ids.has(id)),
  transactions: snapshot.transactions.filter((t) => !ids.has(t.categoryId ?? "")),
});

export const withoutBills = (snapshot: Snapshot): Snapshot =>
  withoutCategories(snapshot, billIds(snapshot));

export const flexibleOnly = (snapshot: Snapshot): Snapshot => {
  const kept = withoutCategories(snapshot, idsOf(snapshot, "fixed", "non_monthly"));
  const paired = pairedIds(snapshot);
  return { ...kept, transactions: kept.transactions.filter((t) => !paired.has(t.id)) };
};

export const otherByDay = (snapshot: Snapshot, month: IsoMonth): Map<IsoDate, Transaction[]> => {
  const counted = new Set(countedSpending(snapshot, month, true).map((t) => parentId(t.id)));
  return byDay(
    withoutPostedPending(snapshot.transactions)
      .filter((t) => monthOf(t.date) === month && !counted.has(t.id))
      .sort((a, b) => a.date.localeCompare(b.date)),
  );
};

export const netCents = (rows: Transaction[]): number =>
  rows.reduce((sum, t) => sum + t.amountCents, 0);
