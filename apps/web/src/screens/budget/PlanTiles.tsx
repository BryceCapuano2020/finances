import { formatDollars, formatSigned } from "@finances/core";
import type { ChipTone } from "../../components/Chip.tsx";
import { Stat } from "../../components/ui.tsx";
import type { PlanComparison, PlanTotals } from "../../lib/planView.ts";

const driftTone = (cents: number): ChipTone =>
  Math.abs(cents) < 50 ? "neutral" : cents > 0 ? "accent" : "pos";

const wholeDollars = (cents: number): number => Math.round(cents / 100) * 100;

export const PlanTiles = ({
  view,
  totals,
  closed,
  projectedCents,
  billsLeftCents,
  days,
}: {
  view: PlanComparison;
  totals: PlanTotals;
  closed: boolean;
  projectedCents: number | null;
  billsLeftCents: number;
  days: number;
}) => {
  const reference = closed ? totals.avgMonthCents : totals.avgToDateCents;
  const drift = wholeDollars(totals.spentCents) - wholeDollars(reference);
  return (
    <section aria-label="Budget pace">
      <div className="tiles">
        {view === "avg" ? (
          <Stat
            label="Flexible"
            value={formatDollars(totals.spentCents)}
            {...(reference > 0
              ? {
                  delta: formatSigned(drift),
                  deltaTone: driftTone(drift),
                  sub: closed ? "vs avg month" : "vs avg month by today",
                }
              : {})}
          />
        ) : (
          <Stat
            label="Flexible"
            value={formatDollars(totals.spentCents)}
            sub={`of ${formatDollars(totals.plannedCents)} planned`}
          />
        )}
        {closed ? null : (
          <>
            <Stat label="Bills left" value={formatDollars(billsLeftCents)} />
            <Stat
              label="Days left"
              value={String(days)}
              sub={
                view === "avg" && projectedCents !== null
                  ? `Projected flexible ${formatDollars(projectedCents)}`
                  : undefined
              }
            />
          </>
        )}
      </div>
    </section>
  );
};
