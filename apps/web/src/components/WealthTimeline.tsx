import {
  type NetWorthJoin,
  type NetWorthRange,
  type WealthTimeline as Timeline,
  wealthLayers,
  wealthRows,
  wealthTableRows,
} from "@finances/core";
import { useMemo } from "react";
import { SERIES_COLOR, StackedAreaChart } from "../charts/StackedAreaChart.tsx";
import { shortDate } from "../lib/dates.ts";
import { formatDollars } from "../lib/format.ts";

const chartName = (range: NetWorthRange) =>
  `Net worth by cash, investments and debt over ${range === "ALL" ? "all time" : range}`;

const Legend = ({ timeline }: { timeline: Timeline }) => {
  const day = timeline.days.at(-1);
  if (!day) return null;
  return (
    <ul className="wealth-legend">
      {wealthRows(day, timeline).map((r) => (
        <li key={r.key} data-series={r.key}>
          <span
            className={r.key === "net" ? "swatch swatch-line" : "swatch"}
            aria-hidden="true"
            style={{ background: SERIES_COLOR[r.key] }}
          />
          {r.name}
        </li>
      ))}
    </ul>
  );
};

const WealthTable = ({ timeline, range }: { timeline: Timeline; range: NetWorthRange }) => {
  const head = wealthRows(
    timeline.days.at(-1) ?? {
      date: "",
      cashCents: 0,
      investmentsCents: 0,
      otherCents: 0,
      debtCents: 0,
      netWorthCents: 0,
    },
    timeline,
  );
  const rows = wealthTableRows(timeline.days, range);
  return (
    // biome-ignore lint/a11y/noNoninteractiveTabindex: a scrolling region must be reachable by keyboard
    <section className="wealth-table-wrap" aria-label={chartName(range)} tabIndex={0}>
      <table className="wealth-table num">
        <caption className="sr">{chartName(range)}</caption>
        <thead>
          <tr>
            <th scope="col">Date</th>
            {head.map((r) => (
              <th key={r.key} scope="col">
                {r.name}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((day, i) => (
            <tr key={day.date} data-date={day.date}>
              <th scope="row">
                {shortDate(day.date)}
                {day.date.slice(0, 4) !== rows[i - 1]?.date.slice(0, 4) ? (
                  <span className="wealth-year">{day.date.slice(0, 4)}</span>
                ) : null}
              </th>
              {wealthRows(day, timeline).map((r) => (
                <td key={r.key}>{formatDollars(r.cents)}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
};

export const WealthTimeline = ({
  timeline,
  range,
  table,
  joins,
}: {
  joins: NetWorthJoin[];
  timeline: Timeline;
  range: NetWorthRange;
  table: boolean;
}) => {
  const layers = useMemo(
    () => wealthLayers(timeline.days, timeline.axis),
    [timeline.days, timeline.axis],
  );
  if (table) return <WealthTable timeline={timeline} range={range} />;
  return (
    <>
      <Legend timeline={timeline} />
      <StackedAreaChart
        days={timeline.days}
        layers={layers}
        axis={timeline.axis}
        drawn={timeline}
        joins={joins}
        label={chartName(range)}
      />
    </>
  );
};
