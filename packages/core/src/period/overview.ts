import type { Snapshot, Transaction } from "../domain.ts";
import { withoutPostedPending } from "../flows/pending.ts";
import { type Period, periodContains } from "./period.ts";

export const OVERVIEW_RECENT = 8;

const newestFirst = (a: Transaction, b: Transaction): number =>
  b.date.localeCompare(a.date) || b.id.localeCompare(a.id);

/**
 * The latest rows in the period, newest first, each under its own date. Transfers stay in and
 * hidden rows stay out.
 */
export const recentTransactions = (
  snapshot: Snapshot,
  period: Period,
  limit = OVERVIEW_RECENT,
): Transaction[] =>
  withoutPostedPending(snapshot.transactions)
    .filter((t) => t.countAsSpending !== false)
    .filter((t) => periodContains(period, t.date))
    .sort(newestFirst)
    .slice(0, limit);
