import { formatAxis, formatDollars } from "@finances/core";
import { useState } from "react";
import { spreadLabels } from "../lib/chartMath.ts";
import { gridlines, makeScale, nearestByTime, project, timeTicks } from "../lib/chartScale.ts";
import { monthLabel, shortDate } from "../lib/dates.ts";
import type { SeriesPoint } from "../lib/networth.ts";
import { DateTicks, EndTags, Gridlines } from "./Axes.tsx";
import { Area, Crosshair, Line, ReferenceLine } from "./Marks.tsx";
import { PlotFrame } from "./PlotFrame.tsx";
import { useWidth } from "./useWidth.ts";

const BASE_MARGIN = { left: 48, right: 96, top: 8, bottom: 28 };
const PHONE_RIGHT = 84;
const END_TAG_HEIGHT = 34;
const PHONE_WIDTH = 520;
const LONG_SPAN_DAYS = 300;

export const TimeSeriesChart = ({
  series,
  reference = [],
  label,
  name = "Portfolio",
  referenceLabel = "Usual",
  referenceDashed = true,
  zeroBased = false,
}: {
  series: SeriesPoint[];
  reference?: SeriesPoint[];
  label: string;
  name?: string;
  referenceLabel?: string;
  referenceDashed?: boolean;
  zeroBased?: boolean;
}) => {
  const [hover, setHover] = useState<number | null>(null);
  const [wrap, W] = useWidth();
  const H = W < PHONE_WIDTH ? 200 : 260;
  const MARGIN = { ...BASE_MARGIN, right: W < PHONE_WIDTH ? PHONE_RIGHT : BASE_MARGIN.right };
  const PLOT = { width: W - MARGIN.left - MARGIN.right, height: H - MARGIN.top - MARGIN.bottom };
  const xTicks = W < PHONE_WIDTH ? 3 : 5;
  if (series.length === 0) return <p className="muted pad">No data yet.</p>;
  const scale = makeScale(
    [...series, ...reference].sort((a, b) => a.date.localeCompare(b.date)),
    PLOT,
    { zero: zeroBased },
  );
  const referenceAt = (date: string) => reference.findLast((p) => p.date === date);
  const dateText = (date: string) =>
    scale.span > LONG_SPAN_DAYS ? monthLabel(date.slice(0, 7)) : shortDate(date);
  const point = hover === null ? null : series[hover];
  const endPoints = [
    ...(reference.length > 0 ? [{ name: referenceLabel, p: reference.at(-1) }] : []),
    { name, p: series.at(-1) },
  ].flatMap((e) => (e.p ? [{ name: e.name, cents: e.p.cents, y: scale.y(e.p.cents) }] : []));
  const half = END_TAG_HEIGHT / 2;
  const endYs = spreadLabels(
    endPoints.map((e) => e.y),
    END_TAG_HEIGHT,
    half,
    PLOT.height - half,
  );
  const endTags = endPoints.map((e, i) => ({
    name: e.name,
    value: formatDollars(e.cents),
    y: endYs[i] ?? e.y,
  }));
  const last = series.at(-1);
  const px = point ? scale.x(point.date) : 0;
  const py = point ? scale.y(point.cents) : 0;

  return (
    <div className="hchart" ref={wrap}>
      <PlotFrame
        width={W}
        height={H}
        margin={MARGIN}
        label={label}
        data-margin-left={MARGIN.left}
        data-from={scale.first}
        data-plot-w={PLOT.width}
        data-plot-h={PLOT.height}
        data-to={reference.length > 0 ? reference.at(-1)?.date : series.at(-1)?.date}
        onPointerMove={(e) => {
          const box = e.currentTarget.getBoundingClientRect();
          setHover(nearestByTime(series, scale, e.clientX - box.left - MARGIN.left));
        }}
        onPointerLeave={() => setHover(null)}
      >
        <Gridlines
          width={PLOT.width}
          lines={gridlines(scale).map((g) => ({ y: g.y, label: formatAxis(g.cents) }))}
        />
        {reference.length > 0 ? (
          <ReferenceLine
            points={project(reference, scale)}
            dash={referenceDashed ? "4 4" : undefined}
            className="hchart-reference"
            stroke="var(--chart-ref)"
            strokeWidth="1.5"
          />
        ) : null}
        <Area points={project(series, scale)} bottom={PLOT.height} className="hchart-fill" />
        <Line
          points={project(series, scale)}
          className="hchart-line"
          stroke="var(--chart-line)"
          strokeWidth="2"
          strokeLinejoin="round"
        />
        <DateTicks
          y={PLOT.height + 20}
          width={PLOT.width}
          ticks={timeTicks([...series, ...reference], scale, xTicks).map((t) => ({
            ...t,
            label: dateText(t.date),
          }))}
        />
        {last ? (
          <circle cx={scale.x(last.date)} cy={scale.y(last.cents)} r="4" fill="var(--chart-line)" />
        ) : null}
        <EndTags tags={endTags} x={PLOT.width + 8} />
        {point ? <Crosshair x={px} y={py} height={PLOT.height} /> : null}
      </PlotFrame>
      {point ? (
        <div
          className="hchart-tip num"
          data-date={point.date}
          style={{ left: MARGIN.left + px, top: MARGIN.top + py }}
        >
          <span className="muted">
            {shortDate(point.date)} {point.date.slice(0, 4)}
          </span>
          <strong>{formatDollars(point.cents)}</strong>
          {referenceAt(point.date) ? (
            <span className="muted">
              {referenceLabel} {formatDollars(referenceAt(point.date)?.cents ?? 0)}
            </span>
          ) : null}
        </div>
      ) : null}
    </div>
  );
};
