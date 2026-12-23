import { dayNumber } from "../dates.ts";
import type { Transaction } from "../domain.ts";
import { BANK_ID_PREFIX } from "../sync/types.ts";

// A charge posts on its own purchase date or the day after, never before it.
const GAPS = [0, 1];

type Posted = { row: Transaction; day: number; fromFeed: boolean; taken: boolean };

const fromFeed = (t: Transaction): boolean => t.id.startsWith(BANK_ID_PREFIX);

const bucketKey = (t: Transaction): string =>
  `${t.accountId}|${t.amountCents}|${(t.sourceMerchant ?? t.merchant).toLowerCase()}`;

/**
 * Each pending row whose own posted row is in the list, with that posted row: same account, amount
 * and merchant, dated that day or the next. Sync already deletes a bank feed's pending row when its
 * posted row arrives, so two feed rows side by side are two charges. One posted row cancels one
 * pending row, same day first. Only posted rows with a waiting amount are grouped and each date is
 * read once, so a long list stays cheap: screens run this again on every edit.
 */
export const postedCopies = (
  rows: Transaction[],
  alone: ReadonlySet<string> = new Set(),
): Map<Transaction, Transaction> => {
  const amounts = new Set<number>();
  for (const t of rows) if (t.pending) amounts.add(t.amountCents);
  const posted = new Map<string, Posted[]>();
  for (const t of rows) {
    if (t.pending || !amounts.has(t.amountCents)) continue;
    const key = bucketKey(t);
    const bucket = posted.get(key) ?? [];
    bucket.push({ row: t, day: dayNumber(t.date), fromFeed: fromFeed(t), taken: false });
    posted.set(key, bucket);
  }
  const waiting = rows.flatMap((t) => {
    const open = t.pending && !alone.has(t.splitOf ?? t.id);
    const bucket = open ? posted.get(bucketKey(t)) : undefined;
    return bucket ? [{ t, bucket, day: dayNumber(t.date) }] : [];
  });
  const replaced = new Map<Transaction, Transaction>();
  for (const gap of GAPS) {
    for (const { t, bucket, day } of waiting) {
      if (replaced.has(t)) continue;
      const match = bucket.find(
        (p) => !p.taken && p.day - day === gap && !(p.fromFeed && fromFeed(t)),
      );
      if (!match) continue;
      match.taken = true;
      replaced.set(t, match.row);
    }
  }
  return replaced;
};

export const withoutPostedPending = (rows: Transaction[]): Transaction[] => {
  const replaced = postedCopies(rows);
  return rows.filter((t) => !replaced.has(t));
};
