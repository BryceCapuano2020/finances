import { addMonths, monthOf } from "../dates.ts";
import type { Cents, IsoDate, IsoMonth, Transaction } from "../domain.ts";

export const MERCHANT_MONTHS = 12;

export interface MonthSpend {
  month: IsoMonth;
  cents: Cents;
}

export interface WeekdaySpend {
  weekday: number;
  cents: Cents;
}

const spend = (t: Transaction): Cents => (t.amountCents < 0 ? -t.amountCents : 0);

const ofMerchant = (transactions: Transaction[], name: string): Transaction[] =>
  transactions.filter((t) => t.merchant === name);

const windowStart = (asOf: IsoDate): IsoMonth => addMonths(monthOf(asOf), 1 - MERCHANT_MONTHS);

export const merchantMonthly = (
  transactions: Transaction[],
  name: string,
  asOf: IsoDate,
): MonthSpend[] => {
  const mine = ofMerchant(transactions, name);
  const first = windowStart(asOf);
  return Array.from({ length: MERCHANT_MONTHS }, (_, i) => {
    const month = addMonths(first, i);
    return {
      month,
      cents: mine.reduce((sum, t) => (monthOf(t.date) === month ? sum + spend(t) : sum), 0),
    };
  });
};

export const merchantSpentCents = (
  transactions: Transaction[],
  name: string,
  asOf: IsoDate,
): Cents => merchantMonthly(transactions, name, asOf).at(-1)?.cents ?? 0;

export const merchantWeekday = (
  transactions: Transaction[],
  name: string,
  asOf: IsoDate,
): WeekdaySpend[] => {
  const from = `${windowStart(asOf)}-01`;
  const totals = Array.from({ length: 7 }, () => 0);
  for (const t of ofMerchant(transactions, name)) {
    if (t.date < from || t.date > asOf) continue;
    const monday = (new Date(`${t.date}T00:00:00Z`).getUTCDay() + 6) % 7;
    totals[monday] = (totals[monday] ?? 0) + spend(t);
  }
  return totals.map((cents, weekday) => ({ weekday, cents }));
};

export const merchantTopCategoryId = (transactions: Transaction[], name: string): string | null => {
  const counts = new Map<string, number>();
  for (const t of ofMerchant(transactions, name))
    if (t.categoryId) counts.set(t.categoryId, (counts.get(t.categoryId) ?? 0) + 1);
  let best: [string, number] | null = null;
  for (const entry of counts) if (!best || entry[1] > best[1]) best = entry;
  return best?.[0] ?? null;
};

export interface VersusAverage {
  averageCents: Cents;
  deltaCents: Cents;
}

export const merchantVersusAverage = (
  transactions: Transaction[],
  name: string,
  asOf: IsoDate,
): VersusAverage => {
  const months = merchantMonthly(transactions, name, asOf);
  const past = months.slice(0, -1);
  const averageCents = Math.round(past.reduce((sum, m) => sum + m.cents, 0) / past.length);
  return { averageCents, deltaCents: (months.at(-1)?.cents ?? 0) - averageCents };
};
