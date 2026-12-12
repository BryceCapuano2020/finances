import type { Cents, DatedBalance, IsoDate, PricePoint } from "../domain.ts";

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

export const carriedClose = (prices: PricePoint[], date: IsoDate): Cents => {
  const sorted = [...prices].sort((a, b) => a.date.localeCompare(b.date));
  const onOrBefore = sorted.filter((p) => p.date <= date).pop();
  return (onOrBefore ?? sorted[0])?.closeCents ?? 0;
};
