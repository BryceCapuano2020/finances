import { addDays, monthEnd, monthOf } from "../dates.ts";
import type { BudgetLine, Category, IsoDate, IsoMonth, Snapshot, Transaction } from "../domain.ts";
import { withoutPostedPending } from "../flows/pending.ts";
import { nextOccurrence } from "../recurring/cadence.ts";
import { liveStreams } from "../recurring/live.ts";
import { unplannedFixedIds } from "./fixed-plan.ts";
import { budgetFor } from "./for-month.ts";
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

const idsOf = (snapshot: Snapshot, ...kinds: Array<Category["variability"]>): Set<string> =>
  new Set(snapshot.categories.filter((c) => kinds.includes(c.variability)).map((c) => c.id));

const fixedIds = (snapshot: Snapshot): Set<string> => idsOf(snapshot, "fixed");

const paidBills = (snapshot: Snapshot, month: IsoMonth): Map<IsoDate, CalendarBill[]> => {
  const unplanned = unplannedFixedIds(snapshot, month);
  const fixed = new Set([...fixedIds(snapshot)].filter((id) => !unplanned.has(id)));
  const names = new Map(snapshot.categories.map((c) => [c.id, c.name]));
  const rows = countedIn(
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
  const fixed = fixedIds(snapshot);
  for (const stream of liveStreams(snapshot.recurring, today)) {
    if (!stream.nextDate || stream.amountCents >= 0 || !fixed.has(stream.categoryId ?? ""))
      continue;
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

export const daySpentCents = (snapshot: Snapshot, date: IsoDate): number =>
  spentCents(dayTransactions(snapshot, date));

const upcomingCents = (snapshot: Snapshot, month: IsoMonth, today: IsoDate): number =>
  [...upcomingBills(snapshot, month, today).values()]
    .flat()
    .reduce((total, bill) => total + bill.amountCents, 0);

export const billsLeftCents = (snapshot: Snapshot, month: IsoMonth, today: IsoDate): number => {
  const fixed = fixedIds(snapshot);
  const planned = budgetFor(snapshot, month).filter((l) => fixed.has(l.categoryId));
  if (planned.length === 0 && month > today.slice(0, 7))
    return upcomingCents(snapshot, month, today);
  const spent = new Map<string, number>();
  for (const t of countedSpending(snapshot, month, true))
    spent.set(t.categoryId ?? "", (spent.get(t.categoryId ?? "") ?? 0) - t.amountCents);
  return budgetFor(snapshot, month)
    .filter((l) => fixed.has(l.categoryId))
    .reduce((total, l) => total + Math.max(0, l.plannedCents - (spent.get(l.categoryId) ?? 0)), 0);
};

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
  const fixed = fixedIds(snapshot);
  const plans = budgetFor(snapshot, month).filter((l) => fixed.has(l.categoryId));
  if (plans.length > 0) {
    const spent = new Map<string, number>();
    for (const t of countedSpending(snapshot, month, true))
      spent.set(t.categoryId ?? "", (spent.get(t.categoryId ?? "") ?? 0) - t.amountCents);
    const paid = (l: BudgetLine) => Math.max(0, spent.get(l.categoryId) ?? 0);
    return {
      paidCents: plans.reduce((total, l) => total + paid(l), 0),
      totalCents: plans.reduce((total, l) => total + Math.max(l.plannedCents, paid(l)), 0),
    };
  }
  const paidCents = [...paidBills(snapshot, month)]
    .filter(([date]) => date <= today)
    .flatMap(([, list]) => list)
    .reduce((total, bill) => total + bill.amountCents, 0);
  return { paidCents, totalCents: paidCents + upcomingCents(snapshot, month, today) };
};

const withoutCategories = (snapshot: Snapshot, ids: Set<string>): Snapshot => ({
  ...snapshot,
  transactions: snapshot.transactions.filter((t) => !ids.has(t.categoryId ?? "")),
});

export const withoutBills = (snapshot: Snapshot): Snapshot =>
  withoutCategories(snapshot, fixedIds(snapshot));

export const flexibleOnly = (snapshot: Snapshot): Snapshot => {
  const kept = withoutCategories(snapshot, idsOf(snapshot, "fixed", "non_monthly"));
  const known = new Set(snapshot.categories.map((c) => c.id));
  const paybacks = new Set((snapshot.paybackLinks ?? []).map((l) => l.paybackId));
  return {
    ...kept,
    transactions: kept.transactions.filter(
      (t) => (t.categoryId !== null && known.has(t.categoryId)) || paybacks.has(t.id),
    ),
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
