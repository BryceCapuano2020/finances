import { projectedFlexibleCents } from "../budget/averages.ts";
import { billsPaid } from "../budget/calendar.ts";
import { includedFlexible } from "../budget/flexible.ts";
import { monthOf } from "../dates.ts";
import type { IsoDate, Snapshot } from "../domain.ts";
import { cashFlow } from "../flows/cash-flow.ts";
import { flowFigures } from "../flows/figures.ts";
import { comparePeriod } from "../period/compare.ts";
import { periodOf } from "../period/period.ts";

export interface HeadlineFigures {
  spentCents: number;
  usualCents: number;
  projectedCents: number | null;
  billsPaidCents: number;
  netWorthCents: number;
  savedCents: number;
}

const netWorthCents = (snapshot: Snapshot) =>
  snapshot.accounts
    .filter((a) => !a.closedOn && !a.hidden)
    .reduce((sum, a) => sum + a.balanceCents, 0);

export const landedFigures = (snapshot: Snapshot, start: IsoDate, end: IsoDate, today: IsoDate) => {
  const nodes = cashFlow(snapshot, start, end, { today }).nodes.map((n) =>
    n.kind === "income" ? { ...n, valueCents: n.valueCents - n.projectedCents } : n,
  );
  return flowFigures(nodes, false);
};

const savedCents = (snapshot: Snapshot, start: IsoDate, end: IsoDate, today: IsoDate) => {
  const landed = landedFigures(snapshot, start, end, today);
  return landed.incomeCents - landed.spentCents;
};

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
    projectedCents: projectedFlexibleCents(snapshot, month, today, "usual", historyFrom),
    billsPaidCents: billsPaid(snapshot, month, today).paidCents,
    netWorthCents: netWorthCents(snapshot),
    savedCents: savedCents(snapshot, period.start, period.end, today),
  };
};
