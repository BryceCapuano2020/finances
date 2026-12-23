import { monthOf } from "../dates.ts";
import type { IsoDate, IsoMonth, OlderSpend, Snapshot } from "../domain.ts";
import { countedTransactions } from "../flows/counted.ts";
import { postingEvidence, serverVerdict } from "../flows/evidence.ts";
import { isSpending } from "./older-range.ts";
import { tiedAcross } from "./older-tied.ts";
import { countedSpending } from "./spend.ts";

// The app loads a window of rows. Spending before it travels as one total per account, category and
// month, worked out from the full history by the same counting rules the screens use.

const totalsBefore = (full: Snapshot, months: IsoMonth[]): OlderSpend["totals"] => {
  const rowCategory = new Map(full.transactions.map((t) => [t.id, t.categoryId]));
  return months.flatMap((month) => {
    const totals = new Map<string, OlderSpend["totals"][number]>();
    for (const t of countedSpending(full, month, true)) {
      const { accountId, categoryId, amountCents } = t;
      const filed = t.splitOf ? (rowCategory.get(t.splitOf) ?? null) : categoryId;
      const key = JSON.stringify([accountId, categoryId, filed, t.pending]);
      const cents = (totals.get(key)?.cents ?? 0) - amountCents;
      const filedAs = filed === categoryId ? {} : { filedAs: filed };
      const unposted = t.pending ? { pending: true as const } : {};
      totals.set(key, { month, accountId, categoryId, ...filedAs, ...unposted, cents });
    }
    return [...totals.values()];
  });
};

// Netting the loaded rows alone misses a payback, transfer or posted row that is older than them.
// Without it they can match a row the full history counts, so those rows are named to stand alone.
const alignedWith = (
  full: Snapshot,
  loaded: Snapshot,
  older: OlderSpend,
): Pick<OlderSpend, "unmatched" | "corrections"> => {
  const whole = countedTransactions(full, true);
  const kept = whole.filter((t) => t.date >= older.before);
  const alone = new Set<string>();
  for (;;) {
    const unmatched = alone.size ? { unmatched: [...alone] } : {};
    const counted = countedTransactions({ ...loaded, older: { ...older, ...unmatched } }, true);
    const found = new Set(counted.map((t) => t.id));
    const lost = kept.filter((t) => !found.has(t.id) && !alone.has(t.splitOf ?? t.id));
    if (lost.length) {
      for (const t of lost) alone.add(t.splitOf ?? t.id);
      continue;
    }
    const cents = new Map(whole.map((t) => [t.id, t.amountCents]));
    const wrong = counted.filter((t) => cents.get(t.id) !== t.amountCents);
    const corrections = Object.fromEntries(wrong.map((t) => [t.id, cents.get(t.id) ?? null]));
    return { ...unmatched, ...(wrong.length ? { corrections } : {}) };
  }
};

/** `full` cut down to the rows dated `from` or later, with the older spending as totals. */
export const windowed = (full: Snapshot, from: IsoDate, evidenceLimit?: number): Snapshot => {
  const transactions = full.transactions.filter((t) => t.date >= from);
  if (transactions.length === full.transactions.length) return full;
  const earlier = full.transactions.filter((t) => t.date < from).map((t) => t.date);
  const firstDate = earlier.reduce((first, date) => (date < first ? date : first));
  // A range that starts inside a month gets that month's total too, for rollover.
  const partial = from.endsWith("-01") ? [] : [monthOf(from)];
  const months = [...new Set([...earlier.map(monthOf), ...partial])].sort();
  const { evidence, ...judged } = postingEvidence(full, from, evidenceLimit);
  const serverJudged = serverVerdict(full, [...transactions, ...evidence], judged);
  const held = {
    ...(evidence.length ? { evidence } : {}),
    ...(serverJudged ? { serverJudged } : {}),
  };
  const tied = tiedAcross(full, from);
  const older = {
    before: from,
    firstDate,
    totals: totalsBefore(full, months),
    ...(tied.length ? { tied } : {}),
  };
  return {
    ...full,
    transactions,
    ...held,
    older: { ...older, ...alignedWith(full, { ...full, transactions, ...held }, older) },
  };
};

/** Counted spending per category in one month, from the totals or from the loaded rows. */
export const monthSpendByCategory = (
  snapshot: Snapshot,
  month: IsoMonth,
  withPending = false,
): Map<string, number> => {
  const { older } = snapshot;
  const rows =
    older && `${month}-01` < older.before
      ? older.totals.filter(
          (t) => t.month === month && (withPending || !t.pending) && isSpending(snapshot, t),
        )
      : countedSpending(snapshot, month, withPending).map((t) => ({ ...t, cents: -t.amountCents }));
  const spent = new Map<string, number>();
  for (const { categoryId, cents } of rows)
    spent.set(categoryId ?? "", (spent.get(categoryId ?? "") ?? 0) + cents);
  return spent;
};

/** Older totals follow a category merge until the next load. */
export const mergeOlderCategory = (older: OlderSpend, from: string, to: string): OlderSpend => {
  const moved = (id: string | null) => (id === from ? to : id);
  return {
    ...older,
    totals: older.totals.map((t) => ({
      ...t,
      categoryId: moved(t.categoryId),
      ...(t.filedAs === undefined ? {} : { filedAs: moved(t.filedAs) }),
    })),
  };
};
