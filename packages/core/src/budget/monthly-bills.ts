import { addDays, addMonths, monthEnd, monthOf } from "../dates.ts";
import type { IsoDate, IsoMonth, Transaction } from "../domain.ts";
import { median } from "./stats.ts";

export interface MonthlyBill {
  amountCents: number;
  merchant: string;
  accountId: string;
  lastDate: IsoDate;
  nextDate: IsoDate;
}

const WINDOW_MONTHS = 6;
const MIN_PAYMENT_MONTHS = 3;
const RECENT_MONTHS = 3;
const FEE_SHARE = 0.2;
const MAIN_SHARE = 0.6;
const PAID_SHARE = 0.8;
const NEAR_SHARE = 0.5;
const DAY_SPREAD = 5;
const END_SPREAD = 2;

const monthIndex = (month: IsoMonth): number =>
  Number(month.slice(0, 4)) * 12 + Number(month.slice(5));

const cents = (t: Transaction): number => -t.amountCents;

const lastDayOf = (month: IsoMonth): number => Number(monthEnd(month).slice(8));

const byMonth = (charges: Transaction[]): Map<IsoMonth, Transaction[]> => {
  const months = new Map<IsoMonth, Transaction[]>();
  for (const t of charges) months.set(monthOf(t.date), [...(months.get(monthOf(t.date)) ?? []), t]);
  return months;
};

const mainCharge = (charges: Transaction[]): Transaction =>
  [...charges].sort(
    (a, b) => cents(b) - cents(a) || a.date.localeCompare(b.date),
  )[0] as Transaction;

const withoutFees = (charges: Transaction[], referenceCents: number): Transaction[] =>
  charges.filter((t) => cents(t) >= referenceCents * FEE_SHARE);

const dueDateIn = (month: IsoMonth, day: number | "end"): IsoDate =>
  day === "end"
    ? monthEnd(month)
    : `${month}-${String(Math.min(day, lastDayOf(month))).padStart(2, "0")}`;

const dueDay = (mains: Transaction[]): number | "end" | null => {
  const fromEnd = mains.map((t) => lastDayOf(monthOf(t.date)) - Number(t.date.slice(8)));
  if (median(fromEnd) === 0 && fromEnd.every((e) => e <= END_SPREAD)) return "end";
  const days = mains.map((t) => Number(t.date.slice(8)));
  const typical = median(days);
  return days.every((d) => Math.abs(d - typical) <= DAY_SPREAD) ? typical : null;
};

export const monthlyBill = (charges: Transaction[], today: IsoDate): MonthlyBill | null => {
  const current = monthOf(today);
  const first = addMonths(current, -WINDOW_MONTHS);
  const recent = byMonth(charges.filter((t) => monthOf(t.date) >= first));
  const reference = median([...recent.values()].map((rows) => cents(mainCharge(rows))));
  const kept = new Map(
    [...recent].map(([month, rows]) => [month, withoutFees(rows, reference)] as const),
  );
  const paidMonths = [...kept]
    .filter(([, rows]) => rows.length > 0)
    .sort(([a], [b]) => (a < b ? -1 : 1));
  const start = paidMonths[0]?.[0];
  if (!start || paidMonths.length < MIN_PAYMENT_MONTHS) return null;
  const span = monthIndex(current) - monthIndex(start) + 1;
  if (paidMonths.length * 2 <= span) return null;
  const mains = paidMonths.filter(([month]) => month < current).map(([, rows]) => mainCharge(rows));
  const day = dueDay(mains.slice(-RECENT_MONTHS));
  const last = mains.at(-1);
  if (day === null || !last) return null;
  return {
    amountCents: median(
      paidMonths
        .slice(-RECENT_MONTHS)
        .map(([, rows]) => rows.reduce((sum, t) => sum + cents(t), 0)),
    ),
    merchant: last.merchant,
    accountId: last.accountId,
    lastDate: last.date,
    nextDate: dueDateIn(addMonths(monthOf(last.date), 1), day),
  };
};

export const monthPaid = (monthCharges: Transaction[], expectedCents: number): boolean => {
  const counted = withoutFees(monthCharges, expectedCents);
  const total = counted.reduce((sum, t) => sum + cents(t), 0);
  const main = counted.length > 0 ? cents(mainCharge(counted)) : 0;
  return total >= expectedCents * PAID_SHARE || main >= expectedCents * MAIN_SHARE;
};

export const paysAbout = (charge: Transaction, expectedCents: number): boolean =>
  Math.abs(cents(charge) - expectedCents) <= expectedCents * NEAR_SHARE;

export const inDueWindow = (charge: Transaction, due: IsoDate): boolean =>
  monthOf(charge.date) === monthOf(due) ||
  (charge.date < due && charge.date >= addDays(due, -DAY_SPREAD));
