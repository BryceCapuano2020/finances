import { heroFigures } from "../budget/hero.ts";
import { addMonths, monthEnd, monthOf } from "../dates.ts";
import type { Cents, IsoDate, NetWorthBandPoint, NetWorthPoint, Snapshot } from "../domain.ts";
import { alignBands } from "../networth/timeline.ts";
import type { Period } from "../period/period.ts";
import { roomFigures } from "../period/rooms.ts";
import { reviewQueue } from "../review/queue.ts";
import { billsView } from "./bills.ts";
import { shownCents, type ViewOptions } from "./rounding.ts";

const REVIEW_CAP = 99;

export interface OverviewStrip {
  planLeftCents: Cents | null;
  billsLeftCents: Cents | null;
  daysLeft: number | null;
  netWorthCents: Cents | null;
  netWorthChangeCents: Cents | null;
  reviewCount: number;
  reviewLabel: string | null;
}

const netOf = (p: NetWorthPoint): Cents => p.assetsCents + p.liabilitiesCents;

// History is shifted so its last point equals live balances, as on Wealth.
const changeSinceLastMonth = (points: NetWorthBandPoint[], today: IsoDate): Cents | null => {
  const base = monthEnd(addMonths(monthOf(today), -1));
  const before = points.filter((p) => p.date <= base).sort((a, b) => a.date.localeCompare(b.date));
  const last = before.at(-1);
  const now = points.at(-1);
  return last && now ? netOf(now) - netOf(last) : null;
};

const shownChange = (cents: Cents | null, whole: boolean): Cents | null =>
  cents === null ? null : shownCents(cents, whole);

export const overviewStrip = (
  snapshot: Snapshot,
  period: Period,
  today: IsoDate,
  history: NetWorthBandPoint[],
  { whole = true }: ViewOptions = {},
): OverviewStrip => {
  const monthly = period.kind === "month";
  const month = monthOf(period.start);
  const past = period.end < today;
  const upcoming = period.start > today;
  const hero = monthly ? heroFigures(snapshot, month, today) : null;
  const netWorthCents = past ? null : roomFigures(snapshot, today).wealth.netWorthCents;
  const count = reviewQueue(snapshot).length;
  return {
    planLeftCents: hero && hero.flexPlanCents > 0 ? shownCents(hero.flexLeftCents, whole) : null,
    billsLeftCents:
      monthly && !past ? billsView(snapshot, month, today, { whole }).leftCents : null,
    daysLeft: hero && !past && !upcoming ? hero.daysLeft : null,
    netWorthCents: netWorthCents === null ? null : shownCents(netWorthCents, whole),
    netWorthChangeCents: past
      ? null
      : shownChange(changeSinceLastMonth(alignBands(history, snapshot.accounts), today), whole),
    reviewCount: count,
    reviewLabel: count === 0 ? null : count > REVIEW_CAP ? `${REVIEW_CAP}+` : String(count),
  };
};
