import { formatAxis, formatDollars } from "@finances/core";
import { useState } from "react";
import { gridlines, linePath, makeScale, nearestByTime, timeTicks } from "../lib/chartScale.ts";
import { monthLabel, shortDate } from "../lib/dates.ts";
import type { SeriesPoint } from "../lib/networth.ts";

const W = 900;
const H = 260;
const MARGIN = { left: 72, right: 8, top: 8, bottom: 28 };
const PLOT = { width: W - MARGIN.left - MARGIN.right, height: H - MARGIN.top - MARGIN.bottom };
const X_TICKS = 5;
const LONG_SPAN_DAYS = 300;

export const HoverChart = ({
  series,
  reference = [],
  label,
  referenceLabel = "Usual",
  referenceDashed = true,
  zeroBased = false,
}: {
  series: SeriesPoint[];
  reference?: SeriesPoint[];
  label: string;
  referenceLabel?: string;
  referenceDashed?: boolean;
  zeroBased?: boolean;
}) => {
  const [hover, setHover] = useState<number | null>(null);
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
  const px = point ? scale.x(point.date) : 0;
  const py = point ? scale.y(point.cents) : 0;

  return (
    <div className="hchart">
      <svg
        viewBox={`0 0 ${W} ${H}`}
        role="img"
        aria-label={label}
        data-from={scale.first}
        data-plot-w={PLOT.width}
        data-plot-h={PLOT.height}
        data-to={reference.length > 0 ? reference.at(-1)?.date : series.at(-1)?.date}
        onPointerMove={(e) => {
          const box = e.currentTarget.getBoundingClientRect();
          const x = ((e.clientX - box.left) / box.width) * W - MARGIN.left;
          setHover(nearestByTime(series, scale, x));
        }}
        onPointerLeave={() => setHover(null)}
      >
        <g transform={`translate(${MARGIN.left} ${MARGIN.top})`}>
          {gridlines(scale).map((g) => (
            <g key={g.y}>
              <line x1="0" x2={PLOT.width} y1={g.y} y2={g.y} className="hchart-grid" />
              <text
                x="-12"
                y={g.y}
                className="hchart-text"
                textAnchor="end"
                dominantBaseline="middle"
              >
                {formatAxis(g.cents)}
              </text>
            </g>
          ))}
          {reference.length > 0 ? (
            <path
              className="hchart-reference"
              d={linePath(reference, scale)}
              fill="none"
              stroke="var(--chart-ref)"
              strokeWidth="1.5"
              strokeDasharray={referenceDashed ? "4 4" : undefined}
            />
          ) : null}
          <path
            className="hchart-line"
            d={linePath(series, scale)}
            fill="none"
            stroke="var(--chart-line)"
            strokeWidth="2"
            strokeLinejoin="round"
          />
          {timeTicks([...series, ...reference], scale, X_TICKS).map((t) => (
            <text
              key={t.date}
              data-date={t.date}
              x={t.x}
              y={PLOT.height + 20}
              className="hchart-text"
              textAnchor={t.x < 20 ? "start" : t.x > PLOT.width - 20 ? "end" : "middle"}
            >
              {dateText(t.date)}
            </text>
          ))}
          {point ? (
            <>
              <line x1={px} x2={px} y1="0" y2={PLOT.height} className="hchart-cross" />
              <circle
                className="hchart-dot"
                cx={px}
                cy={py}
                r="4"
                fill="var(--chart-line)"
                stroke="#fff"
                strokeWidth="2"
              />
            </>
          ) : null}
        </g>
      </svg>
      {point ? (
        <div
          className="hchart-tip num"
          data-date={point.date}
          style={{
            left: `${((MARGIN.left + px) / W) * 100}%`,
            top: `${((MARGIN.top + py) / H) * 100}%`,
          }}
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
