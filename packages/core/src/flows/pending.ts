import { dayNumber } from "../dates.ts";
import type { Transaction } from "../domain.ts";

const MAX_GAP_DAYS = 1;

type Free = { day: number; taken: boolean };

const bucketKey = (t: Transaction): string => `${t.accountId}|${t.amountCents}`;

/**
 * Drops a pending row when a posted row on the same account and amount lands within a day of it.
 * One posted row cancels only one pending row, the earliest listed first. Posted rows are grouped
 * by account and amount, and each date is read once, so a long list stays cheap to filter.
 */
export const withoutPostedPending = (rows: Transaction[]): Transaction[] => {
  const free = new Map<string, Free[]>();
  for (const t of rows) {
    if (t.pending) continue;
    const key = bucketKey(t);
    const bucket = free.get(key) ?? [];
    bucket.push({ day: dayNumber(t.date), taken: false });
    free.set(key, bucket);
  }
  return rows.filter((t) => {
    if (!t.pending) return true;
    const bucket = free.get(bucketKey(t));
    if (!bucket) return true;
    const day = dayNumber(t.date);
    const match = bucket.find((p) => !p.taken && Math.abs(p.day - day) <= MAX_GAP_DAYS);
    if (!match) return true;
    match.taken = true;
    return false;
  });
};
