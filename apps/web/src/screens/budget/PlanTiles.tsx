import type { FlexibleTile, PlanTop } from "@finances/core";
import { CompareChip } from "../../components/CompareChip.tsx";
import { Stat } from "../../components/ui.tsx";
import { formatDollars, formatNet } from "../../lib/format.ts";
import { heroChip } from "../../lib/hero.ts";
import type { PlanComparison } from "../../lib/planView.ts";

export const PlanTiles = ({
  view,
  top,
  tile,
  closed,
  billsLeftCents,
  days,
  unbudgeted = false,
}: {
  view: PlanComparison;
  top: PlanTop;
  tile: FlexibleTile | undefined;
  closed: boolean;
  billsLeftCents: number;
  days: number;
  unbudgeted?: boolean;
}) => {
  if (view === "plan")
    return (
      <section aria-label="Budget pace">
        <div className="tiles plan">
          {unbudgeted ? null : <Stat label="Planned" value={formatDollars(top.plannedCents)} />}
          <Stat label="Spent" value={formatNet(top.spentCents)} />
          {unbudgeted ? null : top.leftCents < 0 ? (
            <div className="plan-over">
              <Stat label="Over" value={formatDollars(-top.leftCents)} />
            </div>
          ) : (
            <Stat label="Left" value={formatDollars(top.leftCents)} />
          )}
        </div>
      </section>
    );
  const reference = tile ? (closed ? tile.avgMonthCents : tile.avgToDateCents) : 0;
  const chip = tile && reference > 0 ? heroChip(tile.vsAvgCents, reference) : null;
  return (
    <section aria-label="Budget pace">
      <div className="tiles plan">
        <Stat
          label="Flexible"
          value={formatNet(tile?.spentCents ?? 0)}
          chip={
            chip ? (
              <CompareChip chip={chip} versus={closed ? "avg month" : "avg month by today"} />
            ) : null
          }
        />
        {closed ? null : (
          <>
            <Stat label="Bills remaining" value={formatDollars(billsLeftCents)} />
            <Stat label="Days left" value={String(days)} />
          </>
        )}
      </div>
    </section>
  );
};
