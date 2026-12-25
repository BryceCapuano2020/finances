import { dayNumber } from "../dates.ts";
import type { Transaction } from "../domain.ts";
import { bankMerchantOf, sourceMerchantOf } from "../merchant/source.ts";
import { BANK_ID_PREFIX } from "../sync/types.ts";
import { mayBeOneShop } from "./shop-words.ts";

// A charge posts on its own purchase date or the day after, never before it.
const GAPS = [0, 1];

type Posted = { row: Transaction; day: number; fromFeed: boolean; taken: boolean };

const fromFeed = (t: Transaction): boolean => t.id.startsWith(BANK_ID_PREFIX);

export const compareIds = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);

const byId = (a: Transaction, b: Transaction): number => compareIds(a.id, b.id);

const bucketKey = (t: Transaction, name: string): string =>
  `${t.accountId}|${t.amountCents}|${name.toLowerCase()}`;

const bankKey = (t: Transaction): string => bucketKey(t, bankMerchantOf(t));
const shownKey = (t: Transaction): string => bucketKey(t, sourceMerchantOf(t));

const toldApart = (a: Transaction, b: Transaction): boolean =>
  a.bankMerchant !== undefined &&
  b.bankMerchant !== undefined &&
  sourceMerchantOf(a).toLowerCase() !== sourceMerchantOf(b).toLowerCase();

type Match = (pending: Transaction, posted: Transaction) => boolean;

const PASSES: { key: (t: Transaction) => string; match: Match }[] = [
  { key: shownKey, match: () => true },
  { key: bankKey, match: (a, b) => !toldApart(a, b) && mayBeOneShop(a, b) },
];

/**
 * Each pending row whose own posted row is in the list, with that posted row: same account, amount
 * and merchant, dated that day or the next. The shown name is tried first. What is left pairs by the
 * bank's name for the merchant, never across two rows that rules named apart or whose bank texts
 * name different shops. Sync already deletes a bank feed's pending row when its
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
  const settled = rows
    .filter((t) => !t.pending && amounts.has(t.amountCents))
    .map((row) => ({ row, day: dayNumber(row.date), fromFeed: fromFeed(row), taken: false }))
    .sort((a, b) => Number(b.fromFeed) - Number(a.fromFeed) || byId(a.row, b.row));
  const buckets = new Map(
    [bankKey, shownKey].map((key) => {
      const posted = new Map<string, Posted[]>();
      for (const entry of settled) {
        const bucket = posted.get(key(entry.row));
        if (bucket) bucket.push(entry);
        else posted.set(key(entry.row), [entry]);
      }
      return [key, posted];
    }),
  );
  const waiting = rows
    .filter((t) => t.pending && !alone.has(t.splitOf ?? t.id))
    .sort(byId)
    .map((t) => ({ t, day: dayNumber(t.date) }));
  const replaced = new Map<Transaction, Transaction>();
  const turns = [false, true].flatMap((excluded) =>
    PASSES.flatMap((pass) =>
      GAPS.flatMap((gap) => [true, false].map((sameName) => ({ excluded, pass, gap, sameName }))),
    ),
  );
  for (const { excluded, pass, gap, sameName } of turns) {
    for (const { t, day } of waiting) {
      if (replaced.has(t) || (t.countAsSpending === false) !== excluded) continue;
      const match = buckets
        .get(pass.key)
        ?.get(pass.key(t))
        ?.find(
          (p) =>
            !p.taken &&
            p.day - day === gap &&
            (!sameName || p.row.merchant === t.merchant) &&
            pass.match(t, p.row) &&
            !(p.fromFeed && fromFeed(t)),
        );
      if (!match) continue;
      match.taken = true;
      replaced.set(t, match.row);
    }
  }
  return replaced;
};
