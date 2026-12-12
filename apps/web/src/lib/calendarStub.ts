import {
  addDays,
  countedSpending,
  type IsoDate,
  type IsoMonth,
  monthEnd,
  type Snapshot,
  type Transaction,
} from "@finances/core";
import { occurrences } from "./recurring.ts";

export interface CalendarBill {
  categoryId: string | null;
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

const WEEK = 7;
const SHADES = 4;

const weekdayOf = (date: IsoDate): number => new Date(`${date}T00:00:00Z`).getUTCDay();

const flexTransactions = (snapshot: Snapshot, month: IsoMonth): Transaction[] => {
  const flexible = new Set(
    snapshot.categories.filter((c) => c.variability === "flexible").map((c) => c.id),
  );
  return countedSpending(snapshot, month).filter(
    (t) => t.categoryId !== null && flexible.has(t.categoryId),
  );
};

export const calendarMonth = (
  snapshot: Snapshot,
  month: IsoMonth,
  today: IsoDate,
): CalendarDay[] => {
  const first: IsoDate = `${month}-01`;
  const start = addDays(first, -weekdayOf(first));
  const end = monthEnd(month);
  const last = addDays(end, WEEK - 1 - weekdayOf(end));
  const spend = new Map<IsoDate, number>();
  for (const t of flexTransactions(snapshot, month)) {
    spend.set(t.date, (spend.get(t.date) ?? 0) - t.amountCents);
  }
  const peak = Math.max(1, ...spend.values());
  const days: CalendarDay[] = [];
  for (let date = start; date <= last; date = addDays(date, 1)) {
    const inMonth = date >= first && date <= end;
    const flexCents = inMonth ? (spend.get(date) ?? 0) : 0;
    const bills = inMonth
      ? snapshot.recurring.flatMap((stream) =>
          occurrences(stream, date, date).map((d) => ({
            categoryId: stream.categoryId,
            name: stream.merchant,
            amountCents: Math.abs(stream.amountCents),
            paid: d <= today,
          })),
        )
      : [];
    days.push({
      date,
      inMonth,
      isToday: date === today,
      isFuture: date > today,
      flexCents,
      shade:
        flexCents <= 0
          ? 0
          : (Math.min(SHADES, Math.ceil((flexCents / peak) * SHADES)) as 1 | 2 | 3 | 4),
      bills,
    });
  }
  return days;
};

export const dayTransactions = (snapshot: Snapshot, date: IsoDate): Transaction[] =>
  flexTransactions(snapshot, date.slice(0, 7)).filter((t) => t.date === date);

export const billsLeftCents = (snapshot: Snapshot, month: IsoMonth, today: IsoDate): number =>
  calendarMonth(snapshot, month, today)
    .filter((d) => d.inMonth)
    .flatMap((d) => d.bills)
    .filter((b) => !b.paid)
    .reduce((sum, b) => sum + b.amountCents, 0);
