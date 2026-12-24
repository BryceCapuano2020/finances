import type { Cents, DatedBalance, IsoDate, PricePoint } from "../domain.ts";
import { upperBound } from "../networth/bisect.ts";

export const carriedTotal = (balances: DatedBalance[], date: IsoDate): Cents => {
  const latest = new Map<string, DatedBalance>();
  for (const b of balances) {
    const current = latest.get(b.accountId);
    if (b.date <= date && (!current || b.date >= current.date)) latest.set(b.accountId, b);
  }
  let total = 0;
  for (const b of latest.values()) total += b.balanceCents;
  return total;
};

const byDate = (a: { date: IsoDate }, b: { date: IsoDate }) => a.date.localeCompare(b.date);

/** `carriedTotal` for one history asked about many days. */
export const carriedTotals = (balances: DatedBalance[]) => {
  const sorted = [...balances].sort(byDate);
  const latest = new Map<string, Cents>();
  let total = 0;
  const totals = sorted.map((b) => {
    total += b.balanceCents - (latest.get(b.accountId) ?? 0);
    latest.set(b.accountId, b.balanceCents);
    return total;
  });
  return (date: IsoDate): Cents => totals[upperBound(sorted, date, (b) => b.date) - 1] ?? 0;
};

export const carriedCloses = (prices: PricePoint[]) => {
  const sorted = [...prices].sort(byDate);
  return (date: IsoDate): Cents =>
    (sorted[upperBound(sorted, date, (p) => p.date) - 1] ?? sorted[0])?.closeCents ?? 0;
};
