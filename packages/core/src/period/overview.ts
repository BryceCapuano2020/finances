import { billsLeftCents } from "../budget/calendar.ts";
import { heroFigures } from "../budget/hero.ts";
import { addMonths, monthEnd, monthOf } from "../dates.ts";
import type { Cents, IsoDate, NetWorthPoint, Snapshot, Transaction } from "../domain.ts";
import { withoutPostedPending } from "../flows/pending.ts";
import { reviewQueue } from "../review/queue.ts";
import { type Period, periodContains } from "./period.ts";
import { roomFigures } from "./rooms.ts";

export const OVERVIEW_RECENT = 8;
const REVIEW_CAP = 99;

export interface OverviewStrip {
  planLeftCents: Cents | null;
  billsLeftCents: Cents | null;
  daysLeft: number | null;
  netWorthCents: Cents;
  netWorthChangeCents: Cents | null;
  reviewCount: number;
  reviewLabel: string | null;
}

const changeSinceLastMonth = (
  points: NetWorthPoint[],
  nowCents: Cents,
  today: IsoDate,
): Cents | null => {
  const base = monthEnd(addMonths(monthOf(today), -1));
  const before = points.filter((p) => p.date <= base).sort((a, b) => a.date.localeCompare(b.date));
  const last = before.at(-1);
  return last ? nowCents - (last.assetsCents + last.liabilitiesCents) : null;
};

export const overviewStrip = (
  snapshot: Snapshot,
  period: Period,
  today: IsoDate,
  history: NetWorthPoint[],
): OverviewStrip => {
  const monthly = period.kind === "month";
  const month = monthOf(period.start);
  const past = period.end < today;
  const upcoming = period.start > today;
  const hero = monthly ? heroFigures(snapshot, month, today) : null;
  const netWorthCents = roomFigures(snapshot, today).wealth.netWorthCents;
  const count = reviewQueue(snapshot).length;
  return {
    planLeftCents: hero && hero.flexPlanCents > 0 ? hero.flexLeftCents : null,
    billsLeftCents: monthly && !past ? billsLeftCents(snapshot, month, today) : null,
    daysLeft: hero && !past && !upcoming ? hero.daysLeft : null,
    netWorthCents,
    netWorthChangeCents: changeSinceLastMonth(history, netWorthCents, today),
    reviewCount: count,
    reviewLabel: count === 0 ? null : count > REVIEW_CAP ? `${REVIEW_CAP}+` : String(count),
  };
};

const newestFirst = (a: Transaction, b: Transaction): number =>
  b.date.localeCompare(a.date) || b.id.localeCompare(a.id);

/**
 * The latest rows in the period, newest first. A pending row counts as today. Transfers stay in
 * and hidden rows stay out.
 */
export const recentTransactions = (
  snapshot: Snapshot,
  period: Period,
  today: IsoDate,
  limit = OVERVIEW_RECENT,
): Transaction[] =>
  withoutPostedPending(snapshot.transactions)
    .filter((t) => t.countAsSpending !== false)
    .map((t) => (t.pending ? { ...t, date: today } : t))
    .filter((t) => periodContains(period, t.date))
    .sort(newestFirst)
    .slice(0, limit);
