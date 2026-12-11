import { formatDollars } from "@finances/core";
import { useState } from "react";
import { dateTicks, nearestIndex, paddedExtent } from "../lib/chartMath.ts";
import { monthLabel, shortDate } from "../lib/dates.ts";
import type { SeriesPoint } from "../lib/networth.ts";

const W = 600;
const H = 200;
const LONG_SPAN_DAYS = 300;
const X_TICKS = 5;

const longRange = (series: SeriesPoint[]): boolean => {
  const first = series[0]?.date;
  const last = series.at(-1)?.date;
  return Boolean(
    first && last && Date.parse(last) - Date.parse(first) > LONG_SPAN_DAYS * 86_400_000,
  );
};

export const HoverChart = ({ series, label }: { series: SeriesPoint[]; label: string }) => {
  const [hover, setHover] = useState<number | null>(null);
  if (series.length === 0) return <p className="muted pad">No data yet.</p>;
  const [lo, hi] = paddedExtent(series.map((p) => p.cents));
  const x = (i: number) => (series.length > 1 ? (i / (series.length - 1)) * W : W / 2);
  const y = (cents: number) => H - ((cents - lo) / (hi - lo)) * H;
  const line = series
    .map((p, i) => `${i ? "L" : "M"}${x(i).toFixed(1)} ${y(p.cents).toFixed(1)}`)
    .join(" ");
  const dateText = (date: string) =>
    longRange(series) ? monthLabel(date.slice(0, 7)) : shortDate(date);
  const point = hover === null ? null : series[hover];
  const pct = (i: number) => (series.length > 1 ? (i / (series.length - 1)) * 100 : 50);

  return (
    <div className="hchart">
      <div className="hchart-y num" aria-hidden="true">
        <span>{formatDollars(hi)}</span>
        <span>{formatDollars((hi + lo) / 2)}</span>
        <span>{formatDollars(lo)}</span>
      </div>
      <div
        className="hchart-plot"
        onPointerMove={(e) => {
          const box = e.currentTarget.getBoundingClientRect();
          setHover(nearestIndex((e.clientX - box.left) / box.width, series.length));
        }}
        onPointerLeave={() => setHover(null)}
      >
        <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" role="img" aria-label={label}>
          <path d={`${line} L${W} ${H} L0 ${H} Z`} fill="var(--accent)" fillOpacity="0.1" />
          <path
            d={line}
            fill="none"
            stroke="var(--accent)"
            strokeWidth="2"
            vectorEffect="non-scaling-stroke"
          />
        </svg>
        {point && hover !== null ? (
          <>
            <div className="hchart-cross" style={{ left: `${pct(hover)}%` }} />
            <div
              className="hchart-dot"
              style={{
                left: `${pct(hover)}%`,
                top: `${((H - y(point.cents)) / H) * 100}%`,
                bottom: "auto",
              }}
            />
            <div
              className="hchart-tip num"
              style={{ left: `${Math.min(88, Math.max(12, pct(hover)))}%` }}
            >
              <span className="muted">
                {shortDate(point.date)} {point.date.slice(0, 4)}
              </span>
              <strong>{formatDollars(point.cents)}</strong>
            </div>
          </>
        ) : null}
      </div>
      <div className="hchart-x num" aria-hidden="true">
        {dateTicks(series.length, X_TICKS).map((i) => (
          <span key={i}>{dateText(series[i]?.date ?? "")}</span>
        ))}
      </div>
    </div>
  );
};
