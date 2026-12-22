import { projectedFlexibleCents } from "../budget/averages.ts";
import { billsPaid } from "../budget/bills.ts";
import { includedFlexible } from "../budget/flexible.ts";
import { monthEnd, monthOf } from "../dates.ts";
import type { IsoDate, IsoMonth, Snapshot } from "../domain.ts";
import { comparePeriod, periodSpentCents } from "../period/compare.ts";
import { periodOf } from "../period/period.ts";
import { cashFlowViews, landedHeadline } from "../views/cash-flow.ts";

export interface HeadlineFigures {
  spentCents: number;
  /** Usual by today, which the drift is against. */
  usualCents: number;
  /** Usual for the whole month, the Avg month line. */
  usualMonthCents: number;
  driftCents: number;
  projectedCents: number | null;
  billsPaidCents: number;
  netWorthCents: number;
  savedCents: number;
}

const netWorthCents = (snapshot: Snapshot) =>
  snapshot.accounts
    .filter((a) => !a.closedOn && !a.hidden)
    .reduce((sum, a) => sum + a.balanceCents, 0);

// The headline's spent figure without the usual line, the projection or anything else. Cheap
// enough to derive on a hover.
export const headlineSpentCents = (snapshot: Snapshot, today: IsoDate): number =>
  periodSpentCents(includedFlexible(snapshot), periodOf("month", today), today);

export const headlineFigures = (
  snapshot: Snapshot,
  today: IsoDate,
  historyFrom?: IsoDate,
): HeadlineFigures => {
  const month = monthOf(today);
  const period = periodOf("month", today);
  const flexible = comparePeriod(includedFlexible(snapshot), period, today, "usual", historyFrom);
  return {
    spentCents: flexible.spentCents,
    // Usual by today, not the whole month, as the Overview chip compares.
    usualCents: flexible.referenceToDateCents,
    usualMonthCents: flexible.referenceTotalCents,
    driftCents: flexible.deltaCents,
    projectedCents: projectedFlexibleCents(snapshot, month, today, "usual", historyFrom),
    billsPaidCents: billsPaid(snapshot, month, today).paidCents,
    netWorthCents: netWorthCents(snapshot),
    savedCents: landedHeadline(snapshot, period.start, period.end, today).savedCents,
  };
};

// The Cash flow headline's rate as a ratio: null until enough of the month's income has landed.
export const monthSavingsRate = (
  snapshot: Snapshot,
  month: IsoMonth,
  today: IsoDate,
): number | null => {
  const views = cashFlowViews(snapshot, `${month}-01`, monthEnd(month), today, { whole: false });
  const percent = views.soFar.headline.ratePercent;
  return percent === null ? null : percent / 100;
};
