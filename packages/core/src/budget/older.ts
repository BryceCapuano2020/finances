import { addDays, addMonths, monthOf } from "../dates.ts";
import type { IsoDate, IsoMonth, OlderSpend, Snapshot, Transaction } from "../domain.ts";
import { countedTransactions } from "../flows/counted.ts";
import { postingEvidence, serverVerdict } from "../flows/evidence.ts";
import { pairedIds } from "../flows/net.ts";
import { billMoneyByRow } from "./bill-money.ts";
import { claimableBefore } from "./older-claimable.ts";
import { firstStart, isIncome, isSpending } from "./older-range.ts";
import { tiedAcross } from "./older-tied.ts";
import { countedSpending } from "./spend.ts";

// The app loads a window of rows. Money before it travels as one total per account, category and
// month, worked out from the full history by the same counting rules the screens use.

const INCOME_DAYS = 89;
const SPENDING_DAYS = 6;

const countedIncome = (full: Snapshot, month: IsoMonth): Transaction[] =>
  countedTransactions(full).filter(
    (t) => monthOf(t.date) === month && isIncome(full, t.categoryId),
  );

const totalled = (
  rows: Transaction[],
  rowCategory: Map<string, string | null>,
  month: IsoMonth,
  bills: Map<string, number>,
): OlderSpend["totals"] => {
  const totals = new Map<string, OlderSpend["totals"][number]>();
  for (const t of rows) {
    const { accountId, categoryId, amountCents } = t;
    const filed = t.splitOf ? (rowCategory.get(t.splitOf) ?? null) : categoryId;
    const key = JSON.stringify([accountId, categoryId, filed, t.pending]);
    const cents = (totals.get(key)?.cents ?? 0) - amountCents;
    const filedAs = filed === categoryId ? {} : { filedAs: filed };
    const unposted = t.pending ? { pending: true as const } : {};
    const bill = (totals.get(key)?.bill ?? 0) + (bills.get(t.id) ?? 0);
    const billed = bill ? { bill } : {};
    totals.set(key, { month, accountId, categoryId, ...filedAs, ...unposted, ...billed, cents });
  }
  return [...totals.values()];
};

const olderRows = (full: Snapshot, months: IsoMonth[]) => {
  const rowCategory = new Map(full.transactions.map((t) => [t.id, t.categoryId]));
  const bills = billMoneyByRow(full);
  return months.map((month) => {
    const spending = countedSpending(full, month, true);
    const income = countedIncome(full, month);
    return { month, spending, income, rowCategory, bills };
  });
};

const totalsBefore = (full: Snapshot, months: IsoMonth[]): OlderSpend["totals"] =>
  olderRows(full, months).flatMap(({ month, spending, income, rowCategory, bills }) =>
    totalled([...spending, ...income], rowCategory, month, bills),
  );

const startsBefore = (
  rows: Transaction[],
  paired: ReadonlySet<string>,
): NonNullable<OlderSpend["starts"]> => {
  const starts = new Map<string, NonNullable<OlderSpend["starts"]>[number]>();
  for (const { id, accountId, categoryId, date, splits = [] } of rows) {
    const own = paired.has(id) ? { paired: true } : {};
    for (const part of [{}, ...splits.map((s) => ({ part: s.categoryId }))]) {
      const key = JSON.stringify([accountId, categoryId, own, part]);
      if (date < (starts.get(key)?.date ?? "9999"))
        starts.set(key, { accountId, categoryId, date, ...own, ...part });
    }
  }
  return [...starts.values()];
};

const daysBefore = (full: Snapshot, from: IsoDate): NonNullable<OlderSpend["days"]> => {
  const months: IsoMonth[] = [];
  for (let m = monthOf(addDays(from, -INCOME_DAYS)); m <= monthOf(from); m = addMonths(m, 1))
    months.push(m);
  return olderRows(full, months).flatMap(({ month, spending, income, rowCategory, bills }) => {
    const rows = [
      ...spending.filter((t) => t.date >= addDays(from, -SPENDING_DAYS)),
      ...income.filter((t) => t.date >= addDays(from, -INCOME_DAYS)),
    ].filter((t) => t.date < from);
    return [...new Set(rows.map((t) => t.date))].flatMap((date) =>
      totalled(
        rows.filter((t) => t.date === date),
        rowCategory,
        month,
        bills,
      ).map((total) => ({ ...total, date })),
    );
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
  const earlier = full.transactions.filter((t) => t.date < from);
  const starts = startsBefore(earlier, pairedIds(full));
  const firstDate = firstStart(starts, from);
  // A range that starts inside a month gets that month's total too, for rollover.
  const partial = from.endsWith("-01") ? [] : [monthOf(from)];
  const months = [...new Set([...earlier.map((t) => monthOf(t.date)), ...partial])].sort();
  const { evidence, ...judged } = postingEvidence(full, from, evidenceLimit);
  const serverJudged = serverVerdict(full, [...transactions, ...evidence], judged);
  const held = {
    ...(evidence.length ? { evidence } : {}),
    ...(serverJudged ? { serverJudged } : {}),
  };
  const tied = tiedAcross(full, from);
  const days = daysBefore(full, from);
  const claimable = claimableBefore(full, from);
  const older = {
    before: from,
    firstDate,
    starts,
    totals: totalsBefore(full, months),
    ...(days.length ? { days } : {}),
    ...(tied.length ? { tied } : {}),
    ...(claimable.length ? { claimable } : {}),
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
  const refiled = <T extends { categoryId: string | null; filedAs?: string | null }>(t: T): T => ({
    ...t,
    categoryId: moved(t.categoryId),
    ...(t.filedAs === undefined ? {} : { filedAs: moved(t.filedAs) }),
  });
  return {
    ...older,
    totals: older.totals.map(refiled),
    ...(older.days ? { days: older.days.map(refiled) } : {}),
    ...(older.starts ? { starts: older.starts.map(refiled) } : {}),
    ...(older.claimable ? { claimable: older.claimable.map(refiled) } : {}),
  };
};
