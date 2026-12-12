import { formatAxis, formatDollars } from "@finances/core";
import { useLayoutEffect, useRef, useState } from "react";
import { gridlines, linePath, makeScale, nearestByTime, timeTicks } from "../lib/chartScale.ts";
import { monthLabel, shortDate } from "../lib/dates.ts";
import type { SeriesPoint } from "../lib/networth.ts";

const MARGIN = { left: 48, right: 8, top: 8, bottom: 28 };
const DEFAULT_WIDTH = 640;
const PHONE_WIDTH = 520;

const useWidth = (): [React.RefObject<HTMLDivElement | null>, number] => {
  const ref = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(DEFAULT_WIDTH);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    setWidth(Math.round(el.getBoundingClientRect().width) || DEFAULT_WIDTH);
    const observer = new ResizeObserver(([entry]) => {
      const next = Math.round(entry?.contentRect.width ?? 0);
      if (next > 0) setWidth(next);
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, []);
  return [ref, width];
};
const LONG_SPAN_DAYS = 300;

export const HoverChart = ({
  series,
  reference = [],
  label,
  referenceLabel = "Usual",
  referenceDashed = true,
  zeroBased = false,
  hero,
  xFormat,
  ticks,
}: {
  series: SeriesPoint[];
  reference?: SeriesPoint[];
  label: string;
  referenceLabel?: string;
  referenceDashed?: boolean;
  zeroBased?: boolean;
  hero?: { tone: "pos" | "neg" | null; endLabel: string };
  xFormat?: (date: string) => string;
  ticks?: number | undefined;
}) => {
  const [hover, setHover] = useState<number | null>(null);
  const [wrap, W] = useWidth();
  const H = W < PHONE_WIDTH ? 220 : 260;
  const PLOT = { width: W - MARGIN.left - MARGIN.right, height: H - MARGIN.top - MARGIN.bottom };
  const xTicks = ticks ?? (W < PHONE_WIDTH ? 3 : 5);
  if (series.length === 0) return <p className="muted pad">No data yet.</p>;
  const scale = makeScale(
    [...series, ...reference].sort((a, b) => a.date.localeCompare(b.date)),
    PLOT,
    { zero: zeroBased },
  );
  const referenceAt = (date: string) => reference.findLast((p) => p.date === date);
  const dateText = (date: string) =>
    xFormat?.(date) ??
    (scale.span > LONG_SPAN_DAYS ? monthLabel(date.slice(0, 7)) : shortDate(date));
  const last = series.at(-1);
  const refEnd = reference.at(-1);
  const shade =
    hero?.tone && reference.length >= series.length
      ? `${linePath(series, scale)} L${reference
          .slice(0, series.length)
          .reverse()
          .map((p) => `${scale.x(p.date)} ${scale.y(p.cents)}`)
          .join(" L")}Z`
      : null;
  const point = hover === null ? null : series[hover];
  const px = point ? scale.x(point.date) : 0;
  const py = point ? scale.y(point.cents) : 0;

  return (
    <div className="hchart" ref={wrap}>
      <svg
        viewBox={`0 0 ${W} ${H}`}
        width={W}
        height={H}
        data-margin-left={MARGIN.left}
        role="img"
        aria-label={label}
        data-from={scale.first}
        data-plot-w={PLOT.width}
        data-plot-h={PLOT.height}
        data-to={reference.length > 0 ? reference.at(-1)?.date : series.at(-1)?.date}
        onPointerMove={(e) => {
          const box = e.currentTarget.getBoundingClientRect();
          const x = e.clientX - box.left - MARGIN.left;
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
          {shade ? <path className={`hchart-shade ${hero?.tone}`} d={shade} stroke="none" /> : null}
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
          {timeTicks([...series, ...reference], scale, xTicks).map((t) => (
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
          {hero && refEnd ? (
            <text
              className="hchart-note"
              x={scale.x(refEnd.date)}
              y={
                scale.y(refEnd.cents) < 16 ? scale.y(refEnd.cents) + 16 : scale.y(refEnd.cents) - 8
              }
              textAnchor="end"
            >
              {hero.endLabel}
            </text>
          ) : null}
          {hero && last ? (
            <>
              <line
                className="hchart-today"
                x1={scale.x(last.date)}
                x2={scale.x(last.date)}
                y1="0"
                y2={PLOT.height}
              />
              <circle
                className="hchart-halo"
                cx={scale.x(last.date)}
                cy={scale.y(last.cents)}
                r="9"
              />
              <circle
                className="hchart-end"
                cx={scale.x(last.date)}
                cy={scale.y(last.cents)}
                r="4.5"
              />
              <text
                className="hchart-note strong"
                x={scale.x(last.date) + (scale.x(last.date) > PLOT.width * 0.75 ? -14 : 14)}
                y={scale.y(last.cents) + (scale.x(last.date) > PLOT.width * 0.75 ? -12 : 4)}
                textAnchor={scale.x(last.date) > PLOT.width * 0.75 ? "end" : "start"}
              >
                {formatDollars(last.cents)}
              </text>
            </>
          ) : null}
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
            left: MARGIN.left + px,
            top: MARGIN.top + py,
          }}
        >
          <span className="muted">
            {xFormat ? xFormat(point.date) : `${shortDate(point.date)} ${point.date.slice(0, 4)}`}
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
