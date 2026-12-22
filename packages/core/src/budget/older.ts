import { monthOf } from "../dates.ts";
import type { IsoDate, IsoMonth, OlderSpend, Snapshot } from "../domain.ts";
import { countedSpending } from "./spend.ts";

// The app loads a window of rows. Spending before it travels as one total per account, category and
// month, worked out from the full history by the same counting rules the screens use.

const totalsBefore = (full: Snapshot, months: IsoMonth[]): OlderSpend["totals"] =>
  months.flatMap((month) => {
    const totals = new Map<string, OlderSpend["totals"][number]>();
    for (const { accountId, categoryId, amountCents } of countedSpending(full, month)) {
      const key = JSON.stringify([accountId, categoryId]);
      const cents = (totals.get(key)?.cents ?? 0) - amountCents;
      totals.set(key, { month, accountId, categoryId, cents });
    }
    return [...totals.values()];
  });

/** `full` cut down to the rows dated `from` or later, with the older spending as totals. */
export const windowed = (full: Snapshot, from: IsoDate): Snapshot => {
  const transactions = full.transactions.filter((t) => t.date >= from);
  if (transactions.length === full.transactions.length) return full;
  const older = full.transactions.filter((t) => t.date < from).map((t) => t.date);
  const firstDate = older.reduce((first, date) => (date < first ? date : first));
  const months = [...new Set(older.map(monthOf))].sort();
  return {
    ...full,
    transactions,
    older: { before: from, firstDate, totals: totalsBefore(full, months) },
  };
};

/** Counted spending per category in one month, from the totals or from the loaded rows. */
export const monthSpendByCategory = (snapshot: Snapshot, month: IsoMonth): Map<string, number> => {
  const { older } = snapshot;
  const rows =
    older && month < monthOf(older.before)
      ? older.totals.filter((t) => t.month === month)
      : countedSpending(snapshot, month).map((t) => ({ ...t, cents: -t.amountCents }));
  const spent = new Map<string, number>();
  for (const { categoryId, cents } of rows)
    spent.set(categoryId ?? "", (spent.get(categoryId ?? "") ?? 0) + cents);
  return spent;
};

export const firstLoadedMonth = (snapshot: Snapshot): IsoMonth | undefined =>
  [snapshot.older?.firstDate, ...snapshot.transactions.map((t) => t.date)]
    .flatMap((date) => (date ? [monthOf(date)] : []))
    .sort()[0];
