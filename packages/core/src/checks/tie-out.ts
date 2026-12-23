import { addDays } from "../dates.ts";
import type { AccountType, Cents, IsoDate } from "../domain.ts";

const WINDOW_DAYS = 30;
const SETTLE_DAYS = 3;
const CONFIRM_DAYS = 4;
const STALE_DAYS = 3;

export interface BalanceSnapshot {
  date: IsoDate;
  balanceCents: Cents;
  postedCents: Cents;
  pendingCents: Cents;
}

export interface BankFeed {
  live: boolean;
  error: boolean;
  unlisted: boolean;
  syncedOn: IsoDate | null;
}

export interface BalanceCheckInput {
  today: IsoDate;
  type: AccountType;
  feed: BankFeed;
  movedOn: IsoDate | null;
  snapshots: BalanceSnapshot[];
}

export type TieOutOutcome = "ties" | "differs" | "unsettled" | "skipped" | "stale";

const gapTies = (from: BalanceSnapshot, to: BalanceSnapshot) => {
  const gap = to.balanceCents - from.balanceCents - (to.postedCents - from.postedCents);
  return gap === 0 || gap === to.pendingCents - from.pendingCents;
};

const tiesAt = (snapshots: BalanceSnapshot[], end: BalanceSnapshot): boolean | null => {
  const since = addDays(end.date, -WINDOW_DAYS);
  const earlier = snapshots.filter((s) => s.date >= since && s.date < end.date);
  const first = earlier[0];
  if (!first) return null;
  const until = addDays(first.date, CONFIRM_DAYS);
  return earlier.some((from) => from.date < until && gapTies(from, end));
};

const isStale = ({ today, feed, snapshots }: BalanceCheckInput) => {
  const oldest = addDays(today, -STALE_DAYS);
  const latest = snapshots.at(-1);
  return (
    !feed.live ||
    feed.error ||
    feed.unlisted ||
    feed.syncedOn === null ||
    feed.syncedOn < oldest ||
    (latest !== undefined && latest.date < oldest)
  );
};

export const tieOutOutcome = (input: BalanceCheckInput): TieOutOutcome => {
  if (input.type !== "cash" && input.type !== "credit") return "skipped";
  if (isStale(input)) return "stale";
  const { movedOn } = input;
  const usable = input.snapshots.filter((s) => movedOn === null || s.date > movedOn);
  const first = usable[0];
  if (!first) return "skipped";
  const settled = usable.filter((s) => s.date >= addDays(first.date, SETTLE_DAYS));
  const latest = settled.at(-1);
  if (!latest) return "skipped";
  const lasting = addDays(latest.date, -CONFIRM_DAYS);
  const anchor = settled.slice(1).findLast((s) => s.date <= lasting);
  const recent = settled
    .filter((s) => !anchor || s.date >= anchor.date)
    .map((s) => tiesAt(settled, s))
    .filter((ties) => ties !== null);
  if (!recent.length) return "skipped";
  if (recent.every((ties) => ties)) return "ties";
  return anchor && recent.every((ties) => !ties) ? "differs" : "unsettled";
};
