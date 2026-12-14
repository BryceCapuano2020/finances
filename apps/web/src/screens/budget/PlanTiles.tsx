import { vsAverageCents } from "@finances/core";
import type { ChipTone } from "../../components/Chip.tsx";
import { Stat } from "../../components/ui.tsx";
import { formatDollars, formatNet, formatSigned } from "../../lib/format.ts";
import type { PlanComparison, PlanTotals } from "../../lib/planView.ts";

const FILLER_KEYS = ["first", "second", "third"];

const driftTone = (cents: number): ChipTone =>
  Math.abs(cents) < 50 ? "neutral" : cents > 0 ? "accent" : "pos";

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
  const drift = vsAverageCents(totals.spentCents, reference);
  const liveTiles = closed ? 0 : 2;
  const avgTiles =
    1 + (reference > 0 ? 1 : 0) + (!closed && projectedCents !== null ? 1 : 0) + liveTiles;
  const planTiles = 2 + liveTiles;
  const fillers = Math.max(avgTiles, planTiles) - (view === "avg" ? avgTiles : planTiles);
  return (
    <section aria-label="Budget pace">
      <div className="tiles">
        {view === "avg" ? (
          <>
            <Stat
              label="Flexible"
              value={formatNet(totals.spentCents)}
              {...(reference > 0
                ? { delta: formatSigned(drift), deltaTone: driftTone(drift) }
                : {})}
            />
            {reference > 0 ? (
              <Stat
                label={closed ? "Avg month" : "Avg month by today"}
                value={formatDollars(reference)}
              />
            ) : null}
            {!closed && projectedCents !== null ? (
              <Stat label="Projected flexible" value={formatNet(projectedCents)} />
            ) : null}
          </>
        ) : (
          <>
            <Stat label="Flexible" value={formatNet(totals.spentCents)} />
            <Stat label="Planned" value={formatDollars(totals.plannedCents)} />
          </>
        )}
        {closed ? null : (
          <>
            <Stat label="Bills left" value={formatDollars(billsLeftCents)} />
            <Stat label="Days left" value={String(days)} />
          </>
        )}
        {FILLER_KEYS.slice(0, fillers).map((key) => (
          <div key={key} className="tile filler" aria-hidden="true" />
        ))}
      </div>
    </section>
  );
};
