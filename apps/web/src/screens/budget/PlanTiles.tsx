import { type PlanSums, vsAverageCents } from "@finances/core";
import { CompareChip } from "../../components/CompareChip.tsx";
import { Stat } from "../../components/ui.tsx";
import { formatDollars, formatNet } from "../../lib/format.ts";
import { heroChip } from "../../lib/hero.ts";
import type { PlanComparison, PlanTotals } from "../../lib/planView.ts";

export const PlanTiles = ({
  view,
  totals,
  plan,
  closed,
  billsLeftCents,
  days,
}: {
  view: PlanComparison;
  totals: PlanTotals;
  plan: PlanSums;
  closed: boolean;
  billsLeftCents: number;
  days: number;
}) => {
  if (view === "plan")
    return (
      <section aria-label="Budget pace">
        <div className="tiles plan">
          <Stat label="Planned" value={formatDollars(plan.plannedCents)} />
          <Stat label="Spent" value={formatNet(plan.spentCents)} />
          {plan.overCents > 0 ? (
            <div className="plan-over">
              <Stat label="Over" value={formatDollars(plan.overCents)} />
            </div>
          ) : (
            <Stat label="Left" value={formatDollars(plan.leftCents)} />
          )}
        </div>
      </section>
    );
  const reference = closed ? totals.avgMonthCents : totals.avgToDateCents;
  const chip =
    view === "avg" && reference > 0
      ? heroChip(vsAverageCents(totals.spentCents, reference), reference)
      : null;
  return (
    <section aria-label="Budget pace">
      <div className="tiles plan">
        <Stat
          label="Flexible"
          value={formatNet(totals.spentCents)}
          chip={
            chip ? (
              <CompareChip chip={chip} versus={closed ? "avg month" : "avg month by today"} />
            ) : null
          }
        />
        {closed ? null : (
          <>
            <Stat label="Bills left" value={formatDollars(billsLeftCents)} />
            <Stat label="Days left" value={String(days)} />
          </>
        )}
      </div>
    </section>
  );
};
