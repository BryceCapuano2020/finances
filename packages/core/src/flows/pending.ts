import { dayNumber } from "../dates.ts";
import type { Transaction } from "../domain.ts";
import { sourceMerchantOf } from "../merchant/source.ts";
import { BANK_ID_PREFIX } from "../sync/types.ts";

// A charge posts on its own purchase date or the day after, never before it.
const GAPS = [0, 1];

type Posted = { row: Transaction; day: number; fromFeed: boolean; taken: boolean };

const fromFeed = (t: Transaction): boolean => t.id.startsWith(BANK_ID_PREFIX);

export const compareIds = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);

const byId = (a: Transaction, b: Transaction): number => compareIds(a.id, b.id);

const bucketKey = (t: Transaction): string => `${t.accountId}|${t.amountCents}`;

const sourceName = (t: Transaction): string => sourceMerchantOf(t).toLowerCase();
const bankName = (t: Transaction): string => (t.bankMerchant ?? sourceMerchantOf(t)).toLowerCase();

// A rename rule may hit one row of the two, or give two bank names the same one.
const sameMerchant = (a: Transaction, b: Transaction): boolean =>
  bankName(a) === bankName(b) || sourceName(a) === sourceName(b);

/**
 * Each pending row whose own posted row is in the list, with that posted row: same account, amount
 * and merchant, dated that day or the next. Sync already deletes a bank feed's pending row when its
 * posted row arrives, so two feed rows side by side are two charges. One posted row cancels one
 * pending row: same day first, then the same shown name, then a bank feed's posted row, then by id,
 * so the order of the rows decides nothing. Excluded pending rows choose after all the others, because totals leave them
 * out before matching and lists do not. Only posted rows with a waiting amount are grouped and each
 * date is read once, so a long list stays cheap: screens run this again on every edit.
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
  for (const bucket of posted.values())
    bucket.sort((a, b) => Number(b.fromFeed) - Number(a.fromFeed) || byId(a.row, b.row));
  const waiting = rows
    .filter((t) => t.pending && !alone.has(t.splitOf ?? t.id))
    .sort(byId)
    .flatMap((t) => {
      const bucket = posted.get(bucketKey(t));
      return bucket ? [{ t, bucket, day: dayNumber(t.date) }] : [];
    });
  const replaced = new Map<Transaction, Transaction>();
  const turns = [false, true].flatMap((excluded) =>
    GAPS.flatMap((gap) => [true, false].map((sameName) => ({ excluded, gap, sameName }))),
  );
  for (const { excluded, gap, sameName } of turns) {
    for (const { t, bucket, day } of waiting) {
      if (replaced.has(t) || (t.countAsSpending === false) !== excluded) continue;
      const match = bucket.find(
        (p) =>
          !p.taken &&
          p.day - day === gap &&
          sameMerchant(p.row, t) &&
          (!sameName || p.row.merchant === t.merchant) &&
          !(p.fromFeed && fromFeed(t)),
      );
      if (!match) continue;
      match.taken = true;
      replaced.set(t, match.row);
    }
  }
  return replaced;
};
