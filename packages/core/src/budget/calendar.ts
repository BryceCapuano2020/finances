import { addDays, addMonths, monthEnd, monthOf } from "../dates.ts";
import type { Category, IsoDate, IsoMonth, Snapshot, Transaction } from "../domain.ts";
import { countedAs, countedTransactions } from "../flows/counted.ts";
import { listedRows } from "../flows/listed.ts";
import { pairedIds } from "../flows/net.ts";
import { pinUnposted } from "../flows/never-posted.ts";
import { type ScheduleEntry, settlingRows, unpaidCents } from "../schedule/index.ts";
import { parentId } from "../splits/index.ts";
import { billCents, lessBills, olderLessBills } from "./bill-money.ts";
import { duesIn, liveEntries, monthBills, owedBills } from "./dues.ts";
import { olderKeeping, olderWhere } from "./older-range.ts";
import { countedSpending, spentCents } from "./spend.ts";

export interface CalendarBill {
  categoryId: string;
  billId: string;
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

const paidBills = (
  snapshot: Snapshot,
  month: IsoMonth,
  today: IsoDate,
): Map<IsoDate, CalendarBill[]> => {
  const near = duesIn(
    snapshot,
    `${addMonths(month, -1)}-01`,
    monthEnd(addMonths(month, 1)),
    today,
  ).filter((d) => d.kind !== "paycheck");
  const dates = new Map(settlingRows(snapshot).map((t) => [t.id, t.date]));
  const paid = new Map<IsoDate, CalendarBill[]>();
  const bills = billIds(snapshot, month);
  const categories = new Map(snapshot.categories.map((c) => [c.id, c.name]));
  const named = namer(snapshot);
  const paidName = ({ categoryId, name }: ReturnType<typeof named>) =>
    (bills.has(categoryId) && categories.get(categoryId)) || name;
  for (const { entry, payments } of near) {
    const days = new Map<IsoDate, number>();
    for (const p of payments) {
      const date = dates.get(p.transactionId) as IsoDate;
      if (monthOf(date) === month) days.set(date, (days.get(date) ?? 0) - p.cents);
    }
    for (const [date, amountCents] of days)
      paid.set(date, [
        ...(paid.get(date) ?? []),
        { ...named(entry), name: paidName(named(entry)), amountCents, paid: true },
      ]);
  }
  return paid;
};

const namer = (snapshot: Snapshot) => {
  const fixed = idsOf(snapshot, "fixed");
  return (entry: ScheduleEntry) => {
    const categoryId = entry.categoryId ?? "";
    const billId = fixed.has(categoryId) ? categoryId : entry.id;
    return { categoryId, billId, name: entry.name };
  };
};

export interface DueBill extends CalendarBill {
  date: IsoDate;
}

export const dueBills = (snapshot: Snapshot, today: IsoDate, to: IsoDate): DueBill[] => {
  const named = namer(snapshot);
  return owedBills(snapshot, today, to).map((due) => ({
    ...named(due.entry),
    date: due.dueOn,
    amountCents: unpaidCents(due),
    paid: false,
  }));
};

export const billAmountsDue = (
  snapshot: Snapshot,
  month: IsoMonth,
  today: IsoDate,
): Map<string, number> => {
  const amounts = new Map<string, number>();
  for (const { entry, expectedCents } of monthBills(snapshot, month, today)) {
    const id = entry.categoryId ?? "";
    amounts.set(id, (amounts.get(id) ?? 0) + expectedCents);
  }
  return amounts;
};

export const billsScheduled = (
  snapshot: Snapshot,
  month: IsoMonth = monthOf(snapshot.asOf),
): Set<string> =>
  new Set(
    liveEntries(snapshot, month)
      .filter((e) => e.kind !== "paycheck")
      .map((e) => e.categoryId ?? ""),
  );

export const billIds = (snapshot: Snapshot, month?: IsoMonth): Set<string> => {
  const scheduled = billsScheduled(snapshot, month);
  return new Set(
    snapshot.categories
      .filter(
        (c) =>
          c.variability === "fixed" || (c.variability === "non_monthly" && scheduled.has(c.id)),
      )
      .map((c) => c.id),
  );
};

export const idsOf = (snapshot: Snapshot, ...kinds: Array<Category["variability"]>): Set<string> =>
  new Set(snapshot.categories.filter((c) => kinds.includes(c.variability)).map((c) => c.id));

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
  const paid = paidBills(snapshot, month, today);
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
  withoutCategories(pinUnposted(snapshot), billIds(snapshot));

export const flexibleOnly = (snapshot: Snapshot): Snapshot => {
  const dropped = new Set([
    ...idsOf(snapshot, "fixed", "non_monthly"),
    ...(snapshot.budgetSettings?.offCategoryIds ?? []),
  ]);
  const paired = pairedIds(snapshot);
  const flexible = (of: Snapshot): Snapshot => {
    const { older } = withoutCategories(of, dropped);
    return {
      ...of,
      ...(older ? { older: olderWhere(older, (t) => !t.paired) } : {}),
      transactions: of.transactions.filter(
        (t) => !dropped.has(t.categoryId ?? "") && !paired.has(t.id),
      ),
    };
  };
  const pinned = pinUnposted(snapshot);
  const rows = flexible(pinned);
  // Paybacks come off their charges first, then the bill money leaves.
  const counted = lessBills(pinned, countedTransactions(rows, true));
  const listed = billCents(pinned, rows.transactions);
  const dated = rows.transactions.map((t) => {
    const cents = listed.get(t.id);
    if (cents === undefined) return t;
    const { splits, ...row } = t;
    return { ...row, amountCents: t.amountCents + cents };
  });
  return {
    ...rows,
    ...(rows.older ? { older: olderLessBills(pinned, rows.older) } : {}),
    transactions: countedAs(dated, counted),
  };
};

export const otherByDay = (snapshot: Snapshot, month: IsoMonth): Map<IsoDate, Transaction[]> => {
  const counted = new Set(countedSpending(snapshot, month, true).map((t) => parentId(t.id)));
  return byDay(
    listedRows(snapshot)
      .filter((t) => monthOf(t.date) === month && !counted.has(t.id))
      .sort((a, b) => a.date.localeCompare(b.date)),
  );
};

export const netCents = (rows: Transaction[]): number =>
  rows.reduce((sum, t) => sum + t.amountCents, 0);

export const splitTransfers = <T extends { categoryId: string | null }>(
  rows: T[],
  kinds: Map<string, string>,
): { transfers: T[]; rest: T[] } => ({
  transfers: rows.filter((t) => kinds.get(t.categoryId ?? "") === "transfer"),
  rest: rows.filter((t) => kinds.get(t.categoryId ?? "") !== "transfer"),
});
