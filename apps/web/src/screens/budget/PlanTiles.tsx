import { vsAverageCents } from "@finances/core";
import { CompareChip } from "../../components/CompareChip.tsx";
import { Stat } from "../../components/ui.tsx";
import { formatDollars, formatNet } from "../../lib/format.ts";
import { heroChip } from "../../lib/hero.ts";
import type { PlanComparison, PlanTotals } from "../../lib/planView.ts";

const FILLER_KEYS = ["first", "second", "third"];

export const PlanTiles = ({
  view,
  totals,
  closed,
  billsLeftCents,
  days,
}: {
  view: PlanComparison;
  totals: PlanTotals;
  closed: boolean;
  billsLeftCents: number;
  days: number;
}) => {
  const reference = closed ? totals.avgMonthCents : totals.avgToDateCents;
  const chip =
    view === "avg" && reference > 0
      ? heroChip(vsAverageCents(totals.spentCents, reference), reference)
      : null;
  const fillers = view === "avg" ? 1 : 0;
  return (
    <section aria-label="Budget pace">
      <div className="tiles">
        <Stat
          label="Flexible"
          value={formatNet(totals.spentCents)}
          chip={
            chip ? (
              <CompareChip chip={chip} versus={closed ? "avg month" : "avg month by today"} />
            ) : null
          }
        />
        {view === "plan" ? (
          <Stat label="Planned" value={formatDollars(totals.plannedCents)} />
        ) : null}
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
