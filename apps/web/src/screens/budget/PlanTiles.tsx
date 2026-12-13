import { formatDollars, formatSigned } from "@finances/core";
import type { ChipTone } from "../../components/Chip.tsx";
import { Stat } from "../../components/ui.tsx";
import type { PlanComparison, PlanTotals } from "../../lib/planView.ts";

const driftTone = (cents: number): ChipTone =>
  Math.abs(cents) < 50 ? "neutral" : cents > 0 ? "accent" : "pos";

export const PlanTiles = ({
  view,
  totals,
  closed,
  flexSpentCents,
  projectedCents,
  billsLeftCents,
  billsDue,
  days,
}: {
  view: PlanComparison;
  totals: PlanTotals;
  closed: boolean;
  flexSpentCents: number;
  projectedCents: number | null;
  billsLeftCents: number;
  billsDue: number;
  days: number;
}) => {
  const drift = totals.spentCents - totals.avgToDateCents;
  return (
    <section aria-label="Budget pace">
      <div className="tiles">
        {view === "avg" ? (
          <Stat
            label="Flexible"
            value={formatDollars(flexSpentCents)}
            delta={formatSigned(drift)}
            deltaTone={driftTone(drift)}
            sub="vs avg by today"
          />
        ) : (
          <Stat
            label="Flexible"
            value={formatDollars(flexSpentCents)}
            sub={`of ${formatDollars(totals.plannedCents)} planned`}
          />
        )}
        {closed ? null : (
          <>
            <Stat
              label="Bills left"
              value={formatDollars(billsLeftCents)}
              sub={`${billsDue} due this month`}
            />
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
