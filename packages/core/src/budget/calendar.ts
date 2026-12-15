import { addDays, monthEnd, monthOf } from "../dates.ts";
import type {
  Category,
  IsoDate,
  IsoMonth,
  RecurringStream,
  Snapshot,
  Transaction,
} from "../domain.ts";
import { pairedIds } from "../flows/net.ts";
import { withoutPostedPending } from "../flows/pending.ts";
import { cadenceOf, type DetectedCadence, nextOccurrence } from "../recurring/cadence.ts";
import { liveStreams } from "../recurring/live.ts";
import { parentId } from "../splits/index.ts";
import { unplannedFixedIds } from "./fixed-plan.ts";
import { inDueWindow, monthlyBill, monthPaid, paysAbout } from "./monthly-bills.ts";
import { countedIn, countedSpending, expenseTransactions, spentCents } from "./spend.ts";
import { median } from "./stats.ts";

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

const billIds = (snapshot: Snapshot): Set<string> => {
  const streamed = new Set(snapshot.recurring.map((s) => s.categoryId ?? ""));
  return new Set(
    snapshot.categories
      .filter(
        (c) => c.variability === "fixed" || (c.variability === "non_monthly" && streamed.has(c.id)),
      )
      .map((c) => c.id),
  );
};

const HISTORY_CHARGES = 6;
const MIN_CHARGES = 3;

const inferredStreams = (snapshot: Snapshot, today: IsoDate): RecurringStream[] => {
  const streamed = new Set(
    [
      ...liveStreams(snapshot.recurring, today),
      ...snapshot.recurring.filter((s) => s.rejected),
    ].map((s) => s.categoryId ?? ""),
  );
  const charges = expenseTransactions(snapshot).filter((t) => t.amountCents < 0 && t.date <= today);
  return [...fixedIds(snapshot)]
    .filter((id) => !streamed.has(id))
    .flatMap((id) => {
      const own = charges
        .filter((t) => t.categoryId === id)
        .sort((a, b) => a.date.localeCompare(b.date))
        .slice(-HISTORY_CHARGES);
      const last = own.at(-1);
      const cadence: DetectedCadence | null =
        own.length >= MIN_CHARGES ? cadenceOf(own.map((t) => t.date)) : null;
      if (cadence !== "weekly" && cadence !== "biweekly") {
        const monthly = monthlyBill(
          charges.filter((t) => t.categoryId === id),
          today,
        );
        if (monthly)
          return [
            {
              id: `inferred-${id}`,
              merchant: monthly.merchant,
              cadence: "monthly" as const,
              amountCents: -monthly.amountCents,
              accountId: monthly.accountId,
              categoryId: id,
              lastDate: monthly.lastDate,
              nextDate: monthly.nextDate,
            },
          ];
      }
      if (!last || !cadence) return [];
      return [
        {
          id: `inferred-${id}`,
          merchant: last.merchant,
          cadence,
          amountCents: median(own.map((t) => t.amountCents)),
          accountId: last.accountId,
          categoryId: id,
          lastDate: last.date,
          nextDate: nextOccurrence(last.date, cadence),
        },
      ];
    });
};

const billStreams = (snapshot: Snapshot, today: IsoDate): RecurringStream[] =>
  liveStreams([...snapshot.recurring, ...inferredStreams(snapshot, today)], today);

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

const paidAlready = (stream: RecurringStream, date: IsoDate, charged: Transaction[]): boolean => {
  if (!PER_MONTH.has(stream.cadence)) return false;
  const near = charged.filter((t) => inDueWindow(t, date));
  const own = near.filter((t) => t.categoryId === stream.categoryId);
  if (stream.id.startsWith("inferred-")) return monthPaid(own, -stream.amountCents);
  return near.some(
    (t) =>
      t.merchant.toLowerCase() === stream.merchant.toLowerCase() ||
      (t.categoryId === stream.categoryId && paysAbout(t, -stream.amountCents)),
  );
};

export const dueBills = (snapshot: Snapshot, today: IsoDate, to: IsoDate): DueBill[] => {
  const ids = billIds(snapshot);
  const charged = snapshot.transactions.filter((t) => t.amountCents < 0 && t.date <= today);
  const due: DueBill[] = [];
  for (const stream of billStreams(snapshot, today)) {
    if (!stream.nextDate || stream.amountCents >= 0 || !ids.has(stream.categoryId ?? "")) continue;
    for (let date = stream.nextDate; date <= to; date = nextOccurrence(date, stream.cadence)) {
      const overdue = PER_MONTH.has(stream.cadence) && monthOf(date) === monthOf(today);
      if ((date <= today && !overdue) || paidAlready(stream, date, charged)) continue;
      due.push({
        date,
        categoryId: stream.categoryId ?? "",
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

export const billDueDates = (
  snapshot: Snapshot,
  month: IsoMonth,
  today: IsoDate,
): Map<string, IsoDate> => {
  const ids = billIds(snapshot);
  const dates = new Map<string, IsoDate>();
  for (const stream of billStreams(snapshot, today)) {
    const id = stream.categoryId ?? "";
    const anchor = stream.nextDate ?? stream.lastDate;
    if (!ids.has(id) || !anchor || dates.has(id)) continue;
    const inMonth = [stream.nextDate, stream.lastDate].find((d) => d && monthOf(d) === month);
    const monthly = stream.cadence === "monthly";
    const day = Math.min(Number(anchor.slice(8, 10)), Number(monthEnd(month).slice(8, 10)));
    const date = inMonth ?? (monthly ? `${month}-${String(day).padStart(2, "0")}` : null);
    if (date) dates.set(id, date);
  }
  return dates;
};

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

const upcomingCents = (snapshot: Snapshot, month: IsoMonth, today: IsoDate): number =>
  [...upcomingBills(snapshot, month, today).values()]
    .flat()
    .reduce((total, bill) => total + bill.amountCents, 0);

export interface ExtraBill {
  paidCents: number;
  dueCents: number;
}

export const extraBills = (
  snapshot: Snapshot,
  month: IsoMonth,
  today: IsoDate,
): Map<string, ExtraBill> => {
  const fixed = fixedIds(snapshot);
  const bills = new Map<string, ExtraBill>();
  const entry = (id: string): ExtraBill => bills.get(id) ?? { paidCents: 0, dueCents: 0 };
  for (const list of paidBills(snapshot, month).values())
    for (const bill of list)
      if (!fixed.has(bill.categoryId))
        bills.set(bill.categoryId, {
          ...entry(bill.categoryId),
          paidCents: entry(bill.categoryId).paidCents + bill.amountCents,
        });
  for (const list of upcomingBills(snapshot, month, today).values())
    for (const bill of list)
      if (!fixed.has(bill.categoryId))
        bills.set(bill.categoryId, {
          ...entry(bill.categoryId),
          dueCents: entry(bill.categoryId).dueCents + bill.amountCents,
        });
  return bills;
};

export const billsLeftCents = (snapshot: Snapshot, month: IsoMonth, today: IsoDate): number =>
  upcomingCents(snapshot, month, today);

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
  return { paidCents, totalCents: paidCents + upcomingCents(snapshot, month, today) };
};

const withoutCategories = (snapshot: Snapshot, ids: Set<string>): Snapshot => ({
  ...snapshot,
  transactions: snapshot.transactions.filter((t) => !ids.has(t.categoryId ?? "")),
});

export const withoutBills = (snapshot: Snapshot): Snapshot =>
  withoutCategories(snapshot, billIds(snapshot));

export const flexibleOnly = (snapshot: Snapshot): Snapshot => {
  const kept = withoutCategories(snapshot, idsOf(snapshot, "fixed", "non_monthly"));
  const known = new Set(snapshot.categories.map((c) => c.id));
  const paybacks = new Set((snapshot.paybackLinks ?? []).map((l) => l.paybackId));
  const paired = pairedIds(snapshot);
  return {
    ...kept,
    transactions: kept.transactions.filter(
      (t) =>
        !paired.has(t.id) &&
        ((t.categoryId !== null && known.has(t.categoryId)) ||
          t.amountCents < 0 ||
          paybacks.has(t.id)),
    ),
  };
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
