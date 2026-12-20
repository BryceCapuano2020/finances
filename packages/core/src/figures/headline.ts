import { projectedFlexibleCents } from "../budget/averages.ts";
import { billsPaid } from "../budget/bills.ts";
import { includedFlexible } from "../budget/flexible.ts";
import { monthOf } from "../dates.ts";
import type { IsoDate, Snapshot } from "../domain.ts";
import { comparePeriod, periodSpentCents } from "../period/compare.ts";
import { periodOf } from "../period/period.ts";
import { landedHeadline } from "../views/cash-flow.ts";

export interface HeadlineFigures {
  spentCents: number;
  usualCents: number;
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
    usualCents: flexible.referenceTotalCents,
    driftCents: flexible.spentCents - flexible.referenceTotalCents,
    projectedCents: projectedFlexibleCents(snapshot, month, today, "usual", historyFrom),
    billsPaidCents: billsPaid(snapshot, month, today).paidCents,
    netWorthCents: netWorthCents(snapshot),
    savedCents: landedHeadline(snapshot, period.start, period.end, today).savedCents,
  };
};
