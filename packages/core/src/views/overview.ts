import { heroFigures } from "../budget/hero.ts";
import { monthEnd, monthOf } from "../dates.ts";
import type { Cents, IsoDate, Snapshot } from "../domain.ts";
import { formatDollars } from "../money.ts";
import type { Period } from "../period/period.ts";
import { reviewQueue } from "../review/queue.ts";
import { billsView } from "./bills.ts";
import { shownCents, type ViewOptions } from "./rounding.ts";

const REVIEW_CAP = 99;
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** The Flexible spending block. Without a plan it is only the spent figure. */
export interface FlexibleBlock {
  /** The flexible plan as shown, or null when there is none. */
  planCents: Cents | null;
  /** `of $X`, or null with no plan. */
  ofLabel: string | null;
  /** 0 to 1 share of the plan spent, or null with no plan. */
  usedFraction: number | null;
  /** 0 to 1 share of the month gone, or null unless today is inside the month. */
  monthFraction: number | null;
  /** `$X to spend` or `$X over`, or null with no plan. */
  leftLabel: string | null;
  over: boolean;
  /** `N days to go`, or null for past and upcoming months. */
  daysLabel: string | null;
}

export interface BillsBlock {
  leftCents: Cents;
  /** `Next: <bill>, <Mon D>`, or null when no due date is known. */
  nextLabel: string | null;
}

export interface OverviewStrip {
  /** Null outside a month: Day, Week and Year show only the spent figure. */
  flexible: FlexibleBlock | null;
  /** Null when no bill is unpaid, and for past months and other period kinds. */
  bills: BillsBlock | null;
  reviewCount: number;
  reviewLabel: string | null;
}

/** The sidebar badge text: the count, capped at 99+, or null when nothing waits. */
export const reviewBadge = (count: number): string | null =>
  count === 0 ? null : count > REVIEW_CAP ? `${REVIEW_CAP}+` : String(count);

const dayLabel = (date: IsoDate): string =>
  `${MONTHS[Number(date.slice(5, 7)) - 1]} ${Number(date.slice(8, 10))}`;

const daysToGo = (days: number): string => `${days} ${days === 1 ? "day" : "days"} to go`;

const flexibleBlock = (
  snapshot: Snapshot,
  period: Period,
  today: IsoDate,
  whole: boolean,
): FlexibleBlock => {
  const month = monthOf(period.start);
  const hero = heroFigures(snapshot, month, today);
  const current = month === monthOf(today);
  const money = (cents: Cents): string => {
    // Under a dollar, show the cents so a small overage never reads as $0 over.
    const exact = !whole || (Math.abs(cents) < 100 && cents !== 0);
    return formatDollars(cents, { cents: exact });
  };
  const planned = hero.flexPlanCents > 0;
  const plan = shownCents(hero.flexPlanCents, whole);
  const left = shownCents(hero.flexLeftCents, whole);
  const over = planned && hero.flexLeftCents < 0;
  return {
    planCents: planned ? plan : null,
    ofLabel: planned ? `of ${money(plan)}` : null,
    // Flexible spent is the plan minus what is left, so rent and other bills never fill the bar.
    usedFraction: planned
      ? Math.min(1, Math.max(0, (hero.flexPlanCents - hero.flexLeftCents) / hero.flexPlanCents))
      : null,
    monthFraction: current
      ? Number(today.slice(8, 10)) / Number(monthEnd(month).slice(8, 10))
      : null,
    leftLabel: !planned ? null : over ? `${money(-left)} over` : `${money(left)} to spend`,
    over,
    daysLabel: current ? daysToGo(hero.daysLeft) : null,
  };
};

const billsBlock = (
  snapshot: Snapshot,
  period: Period,
  today: IsoDate,
  whole: boolean,
): BillsBlock | null => {
  const month = monthOf(period.start);
  const view = billsView(snapshot, month, today, { whole });
  if (view.leftCents <= 0) return null;
  const next = view.rows
    .filter((r) => !r.paid)
    .sort((a, b) => a.dueDate.localeCompare(b.dueDate))[0];
  return {
    leftCents: view.leftCents,
    nextLabel: next ? `Next: ${next.name}, ${dayLabel(next.dueDate)}` : null,
  };
};

export const overviewStrip = (
  snapshot: Snapshot,
  period: Period,
  today: IsoDate,
  { whole = true }: ViewOptions = {},
): OverviewStrip => {
  const monthly = period.kind === "month";
  const past = period.end < today;
  const count = reviewQueue(snapshot).length;
  return {
    flexible: monthly ? flexibleBlock(snapshot, period, today, whole) : null,
    bills: monthly && !past ? billsBlock(snapshot, period, today, whole) : null,
    reviewCount: count,
    reviewLabel: reviewBadge(count),
  };
};
