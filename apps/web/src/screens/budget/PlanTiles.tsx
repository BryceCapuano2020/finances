import { formatDollars, formatSigned } from "@finances/core";
import type { ChipTone } from "../../components/Chip.tsx";
import { Stat } from "../../components/ui.tsx";
import type { PlanComparison, PlanTotals } from "../../lib/planView.ts";

const driftTone = (cents: number): ChipTone =>
  Math.abs(cents) < 50 ? "neutral" : cents > 0 ? "accent" : "pos";

export const PlanTiles = ({
  view,
  totals,
  flexSpentCents,
  projectedCents,
  flexLeftCents,
  billsLeftCents,
  billsDue,
  days,
}: {
  view: PlanComparison;
  totals: PlanTotals;
  flexSpentCents: number;
  projectedCents: number | null;
  flexLeftCents: number;
  billsLeftCents: number;
  billsDue: number;
  days: number;
}) => {
  const drift = totals.spentCents - totals.avgToDateCents;
  const perDay = days > 0 && flexLeftCents > 0 ? Math.round(flexLeftCents / days) : null;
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
            label="Flexible left"
            value={formatDollars(flexLeftCents)}
            sub={`of ${formatDollars(totals.plannedCents)} planned`}
          />
        )}
        <Stat
          label="Bills left"
          value={formatDollars(billsLeftCents)}
          sub={`${billsDue} due this month`}
        />
        <Stat
          label="Days left"
          value={String(days)}
          sub={
            view === "avg"
              ? projectedCents === null
                ? undefined
                : `Projected flexible ${formatDollars(projectedCents)}`
              : perDay === null
                ? undefined
                : `${formatDollars(perDay)} a day to stay on plan`
          }
        />
      </div>
    </section>
  );
};
