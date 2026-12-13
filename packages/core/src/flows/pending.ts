import { daysBetween } from "../dates.ts";
import type { Transaction } from "../domain.ts";

const MAX_GAP_DAYS = 1;

const matches = (pending: Transaction, posted: Transaction): boolean =>
  !posted.pending &&
  posted.accountId === pending.accountId &&
  posted.amountCents === pending.amountCents &&
  Math.abs(daysBetween(pending.date, posted.date)) <= MAX_GAP_DAYS;

export const withoutPostedPending = (rows: Transaction[]): Transaction[] => {
  const free = rows.filter((t) => !t.pending);
  return rows.filter((t) => {
    if (!t.pending) return true;
    const at = free.findIndex((p) => matches(t, p));
    if (at < 0) return true;
    free.splice(at, 1);
    return false;
  });
};
