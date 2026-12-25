import { daysBetween } from "../dates.ts";
import type { Cents, DatedBalance } from "../domain.ts";

const MAX_DIP_DAYS = 3;
const MIN_DROP_PERCENT = 10;
const MIN_DROP_CENTS = 50000;
const RECOVERY_PERCENT = 3;

const isDip = (cents: Cents, good: Cents): boolean => {
  if (good === 0) return false;
  if (cents === 0) return true;
  const drop = Math.abs(good) - Math.abs(cents);
  return drop >= MIN_DROP_CENTS && drop * 100 >= Math.abs(good) * MIN_DROP_PERCENT;
};

const recovered = (cents: Cents, good: Cents): boolean =>
  Math.abs(cents - good) * 100 <= Math.abs(good) * RECOVERY_PERCENT;

const dipEnd = (rows: DatedBalance[], start: number, good: Cents): number => {
  let end = start;
  while (rows[end] && isDip(rows[end]?.balanceCents ?? 0, good)) end++;
  const first = rows[start];
  const back = rows[end];
  const short = first && back && daysBetween(first.date, back.date) <= MAX_DIP_DAYS;
  return back && short && recovered(back.balanceCents, good) ? end : start;
};

const interpolate = (from: DatedBalance, to: DatedBalance, date: string): Cents =>
  Math.round(
    from.balanceCents +
      ((to.balanceCents - from.balanceCents) * daysBetween(from.date, date)) /
        daysBetween(from.date, to.date),
  );

export const smoothDips = (balances: DatedBalance[]): DatedBalance[] => {
  if (balances[0]?.exact) return balances;
  const rows = balances.map((b) => ({ ...b }));
  let good = rows[0];
  let i = 1;
  while (good && i < rows.length) {
    const row = rows[i] as DatedBalance;
    const end = isDip(row.balanceCents, good.balanceCents) ? dipEnd(rows, i, good.balanceCents) : i;
    const back = rows[end];
    for (let j = i; j < end; j++) {
      if (back)
        (rows[j] as DatedBalance).balanceCents = interpolate(
          good,
          back,
          (rows[j] as DatedBalance).date,
        );
    }
    i = Math.max(end, i);
    good = rows[i] ?? good;
    i++;
  }
  return rows;
};
