import { memo } from "react";
import { longDay } from "../../lib/dates.ts";
import { formatNet } from "../../lib/format.ts";
import type { DayGroup as Group } from "../../lib/groupByDay.ts";
import { type RowsProps, TxRows } from "./TxRows.tsx";

export const NO_IDS: ReadonlySet<string> = new Set();

const DaySpend = ({ cents }: { cents: number }) =>
  cents === 0 ? null : <span className={`num ${cents < 0 ? "pos" : ""}`}>{formatNet(cents)}</span>;

export const DayGroup = memo(
  ({ group, spendCents, ...rows }: RowsProps & { group: Group; spendCents: number }) => (
    <section aria-label={group.date}>
      <h2 className="day-head">
        <span>{longDay(group.date)}</span>
        <DaySpend cents={spendCents} />
      </h2>
      <TxRows items={group.items} {...rows} />
    </section>
  ),
);
