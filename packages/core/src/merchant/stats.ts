import { vsAverageCents } from "../budget/figures.ts";
import { addMonths, monthOf } from "../dates.ts";
import type { Cents, IsoDate, IsoMonth, Snapshot, Transaction } from "../domain.ts";
import { neverPostedIds, pinUnposted } from "../flows/never-posted.ts";
import { comparePeriod } from "../period/compare.ts";
import { periodOf } from "../period/period.ts";
import { sourceMerchantOf } from "./source.ts";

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
  transactions.filter((t) => sourceMerchantOf(t) === name);

const windowStart = (asOf: IsoDate): IsoMonth => addMonths(monthOf(asOf), 1 - MERCHANT_MONTHS);

export const merchantRows = (snapshot: Snapshot): Transaction[] => {
  const never = neverPostedIds(snapshot);
  return snapshot.transactions.filter((t) => !never.has(t.id));
};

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

export const merchantAverageCents = (
  transactions: Transaction[],
  name: string,
  asOf: IsoDate,
): Cents => {
  const prior = merchantMonthly(transactions, name, asOf).slice(0, -1);
  const first = prior.findIndex((m) => m.cents > 0);
  if (first < 0) return 0;
  const counted = prior.slice(first);
  return Math.round(counted.reduce((sum, m) => sum + m.cents, 0) / counted.length);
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

export const merchantWeekdayAverageCents = (
  transactions: Transaction[],
  name: string,
  asOf: IsoDate,
): Cents => {
  const days = merchantWeekday(transactions, name, asOf);
  return Math.round(days.reduce((sum, d) => sum + d.cents, 0) / days.length);
};

export const merchantTopCategoryId = (transactions: Transaction[], name: string): string | null => {
  const counts = new Map<string, number>();
  for (const t of ofMerchant(transactions, name))
    if (t.categoryId) counts.set(t.categoryId, (counts.get(t.categoryId) ?? 0) + 1);
  let best: [string, number] | null = null;
  for (const entry of counts) if (!best || entry[1] > best[1]) best = entry;
  return best?.[0] ?? null;
};

export interface VersusUsual {
  gapCents: Cents;
  usualToDateCents: Cents;
  usualMonthCents: Cents;
  complete: boolean;
}

const chargesOnceAMonth = (mine: Transaction[], today: IsoDate): boolean => {
  const thisMonth = monthOf(today);
  const byMonth = new Map<IsoMonth, number[]>();
  for (const t of mine) {
    const month = monthOf(t.date);
    if (t.amountCents >= 0 || month >= thisMonth || month < windowStart(today)) continue;
    byMonth.set(month, [...(byMonth.get(month) ?? []), Number(t.date.slice(8, 10))]);
  }
  const months = [...byMonth.values()];
  const single = months.filter((days) => days.length === 1);
  return months.length >= 2 && single.length * 2 > months.length;
};

export const merchantVersusUsual = (
  snapshot: Snapshot,
  name: string,
  today: IsoDate,
): VersusUsual => {
  const never = neverPostedIds(snapshot);
  const rows = pinUnposted(snapshot).transactions.filter((t) => !never.has(t.id));
  const mine = ofMerchant(rows, name);
  const cmp = comparePeriod(
    { ...snapshot, transactions: mine },
    periodOf("month", `${monthOf(today)}-01`),
    today,
    "usual",
  );
  const usualMonthCents = cmp.referenceTotalCents;
  if (chargesOnceAMonth(mine, today))
    return {
      gapCents: vsAverageCents(cmp.spentCents, usualMonthCents),
      usualToDateCents: usualMonthCents,
      usualMonthCents,
      complete: cmp.referenceComplete && cmp.spentCents > 0,
    };
  return {
    gapCents: vsAverageCents(cmp.spentCents, cmp.referenceToDateCents),
    usualToDateCents: cmp.referenceToDateCents,
    usualMonthCents,
    complete: cmp.referenceComplete,
  };
};
