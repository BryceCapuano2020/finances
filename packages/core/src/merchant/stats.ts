import { vsAverageCents } from "../budget/figures.ts";
import { expenseTransactions, inMonth, isExcluded, spentCents } from "../budget/spend.ts";
import { addMonths, monthOf } from "../dates.ts";
import type { Cents, IsoDate, IsoMonth, Snapshot, Transaction } from "../domain.ts";
import { onlyCounted } from "../flows/counted.ts";
import { neverPostedIds } from "../flows/never-posted.ts";
import { comparePeriod } from "../period/compare.ts";
import { periodOf } from "../period/period.ts";
import { parentId } from "../splits/index.ts";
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

const ofMerchant = (transactions: Transaction[], name: string): Transaction[] =>
  transactions.filter((t) => sourceMerchantOf(t) === name);

const windowStart = (asOf: IsoDate): IsoMonth => addMonths(monthOf(asOf), 1 - MERCHANT_MONTHS);

const countedRows = (snapshot: Snapshot): Transaction[] =>
  expenseTransactions(snapshot, true).filter((t) => !isExcluded(t));

const countedOf = (snapshot: Snapshot, name: string): Transaction[] =>
  ofMerchant(countedRows(snapshot), name);

export const merchantRows = (snapshot: Snapshot): Transaction[] => {
  const lines = new Map<string, Transaction[]>();
  for (const t of countedRows(snapshot)) {
    const id = t.splitOf ?? t.id;
    lines.set(id, [...(lines.get(id) ?? []), t]);
  }
  const never = neverPostedIds(snapshot);
  return snapshot.transactions
    .filter((t) => !never.has(t.id))
    .flatMap((t) => lines.get(t.id) ?? [{ ...t, categoryId: null }]);
};

export const merchantMonthly = (snapshot: Snapshot, name: string, asOf: IsoDate): MonthSpend[] => {
  const mine = countedOf(snapshot, name);
  const first = windowStart(asOf);
  return Array.from({ length: MERCHANT_MONTHS }, (_, i) => {
    const month = addMonths(first, i);
    return { month, cents: spentCents(inMonth(mine, month)) };
  });
};

export const merchantAverageCents = (snapshot: Snapshot, name: string, asOf: IsoDate): Cents =>
  merchantKnownAverageCents(snapshot, name, asOf) ?? 0;

export const merchantKnownAverageCents = (
  snapshot: Snapshot,
  name: string,
  asOf: IsoDate,
): Cents | null => {
  const prior = merchantMonthly(snapshot, name, asOf).slice(0, -1);
  const charged = new Set(
    countedOf(snapshot, name)
      .filter((t) => t.amountCents <= 0)
      .map((t) => monthOf(t.date)),
  );
  const first = prior.findIndex((m) => charged.has(m.month));
  if (first < 0) return null;
  const counted = prior.slice(first);
  return Math.round(counted.reduce((sum, m) => sum + m.cents, 0) / counted.length);
};

export const merchantSpentCents = (snapshot: Snapshot, name: string, asOf: IsoDate): Cents =>
  merchantMonthly(snapshot, name, asOf).at(-1)?.cents ?? 0;

export const merchantWeekday = (
  snapshot: Snapshot,
  name: string,
  asOf: IsoDate,
): WeekdaySpend[] => {
  const from = `${windowStart(asOf)}-01`;
  const totals = Array.from({ length: 7 }, () => 0);
  for (const t of countedOf(snapshot, name)) {
    if (t.date < from || t.date > asOf) continue;
    const monday = (new Date(`${t.date}T00:00:00Z`).getUTCDay() + 6) % 7;
    totals[monday] = (totals[monday] ?? 0) - t.amountCents;
  }
  return totals.map((cents, weekday) => ({ weekday, cents }));
};

export const merchantWeekdayAverageCents = (
  snapshot: Snapshot,
  name: string,
  asOf: IsoDate,
): Cents => {
  const days = merchantWeekday(snapshot, name, asOf);
  return Math.round(days.reduce((sum, d) => sum + d.cents, 0) / days.length);
};

export const merchantTopCategoryId = (transactions: Transaction[], name: string): string | null => {
  const bought = new Map<string, Set<string>>();
  for (const t of ofMerchant(transactions, name))
    if (t.categoryId)
      bought.set(t.categoryId, (bought.get(t.categoryId) ?? new Set()).add(t.splitOf ?? t.id));
  let best: [string, number] | null = null;
  for (const [id, { size }] of bought) if (!best || size > best[1]) best = [id, size];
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
  const byMonth = new Map<IsoMonth, Set<string>>();
  for (const t of mine) {
    const month = monthOf(t.date);
    if (t.amountCents >= 0 || month >= thisMonth || month < windowStart(today)) continue;
    byMonth.set(month, (byMonth.get(month) ?? new Set()).add(parentId(t.id)));
  }
  const months = [...byMonth.values()];
  const single = months.filter((charges) => charges.size === 1);
  return months.length >= 2 && single.length * 2 > months.length;
};

export const merchantVersusUsual = (
  snapshot: Snapshot,
  name: string,
  today: IsoDate,
): VersusUsual => {
  const mine = countedOf(snapshot, name);
  const cmp = comparePeriod(
    onlyCounted(snapshot, mine),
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
