import { type Period, vsAverageCents } from "@finances/core";
import { type KeyboardEvent, type PointerEvent, useLayoutEffect, useRef, useState } from "react";
import { useData } from "../data.tsx";
import { indexTicks, spreadLabels } from "../lib/chartMath.ts";
import { spendAxisTicks } from "../lib/chartScale.ts";
import { formatNet, formatSigned } from "../lib/format.ts";
import { gapChart, gapSeries, type SpendingChart } from "../lib/hero.ts";
import { hoverIndex, hoverLabel, keyStep, tickLabel } from "../lib/heroHover.ts";
import { spendChart } from "../lib/spendChart.ts";
import { EndDot } from "./EndDot.tsx";
import { gapSegments } from "./gapSegments.ts";
import { Area, Band, Line, ReferenceLine, TodayRule } from "./Marks.tsx";
import { type EndLabel, EndLabels, PLOT_HEIGHT, XTicks, YTicks } from "./PaceAxes.tsx";
import { PlotFrame } from "./PlotFrame.tsx";
import type { Pt } from "./path.ts";
import { useWidth } from "./useWidth.ts";

const W = 1000;
const H = 100;
const END_LABEL_GAP = 42;
const MAX_X_TICKS = 5;
const TICK_SPACING = 60;
const TIP_LIFT = 14;

const bandPoints = (
  bills: number[],
  y: (cents: number) => number,
  zero: number,
  length: number,
): Pt[] =>
  bills.flatMap((cents, i) => {
    const x = i / (length - 1);
    return i === 0
      ? [{ x, y: zero }]
      : [
          { x, y: y(bills[i - 1] ?? 0) },
          { x, y: y(cents) },
        ];
  });

const scaled = (points: Pt[]): Pt[] => points.map((p) => ({ x: p.x * W, y: p.y * H }));

export const PaceChart = ({
  current,
  reference,
  projection,
  period,
  hover,
  onHover,
  referenceName,
  versus,
  label,
  chart: mode,
  bills,
  first,
}: {
  current: number[];
  reference: number[];
  projection: number[] | null;
  period: Period;
  hover: number | null;
  onHover: (index: number | null) => void;
  referenceName: string;
  versus: string;
  label: string;
  chart: SpendingChart;
  bills: number[] | null;
  first: number;
}) => {
  const { today } = useData();
  const [plotRef, width] = useWidth();
  const last = current.length - 1;
  const projectedCents = projection?.at(-1) ?? null;
  const partial = period.start <= today && today <= period.end;
  const upcoming = period.start > today;
  const length = Math.max(reference.length, current.length, 2);
  const steppable = length > 2;
  const from = Math.min(Math.max(0, first - 1), Math.max(last, 0));
  const difference = mode === "difference" && reference.length > 0;
  const gap = gapSeries(current, reference, projection !== null);
  const flat = gapChart(gap.line, gap.projection, length);
  const chart = spendChart({ current, reference, projection });
  const referenceTotal = reference.at(-1) ?? 0;
  const fullLine = scaled(difference ? flat.line : chart.line);
  const line = fullLine.slice(from);
  const fullReference = difference ? [] : scaled(chart.referenceLine);
  const referenceLine = fullReference.slice(from);
  const projectionLine = difference ? flat.projection : chart.projection;
  const end = difference ? flat.end : chart.end;
  const yTicks = difference
    ? flat.ticks
    : spendAxisTicks(chart.top, chart.bottom).map((cents) => ({
        cents,
        y: (chart.top - cents) / (chart.top - chart.bottom),
      }));
  const zeroY = difference ? 0.5 : chart.zero;
  const band =
    bills && !difference
      ? bandPoints(
          bills,
          (cents) => (chart.top - cents) / (chart.top - chart.bottom),
          chart.zero,
          length,
        )
      : null;
  const xTicks = indexTicks(
    length - 1,
    Math.max(2, Math.min(MAX_X_TICKS, Math.floor(width / TICK_SPACING))),
  ).map((i) => ({
    x: i / (length - 1),
    label: tickLabel(period, i),
  }));
  const ends: Omit<EndLabel, "y">[] = [];
  const endYs: number[] = [];
  const addEnd = (name: string, cents: number, y: number) => {
    ends.push({ name, cents });
    endYs.push(y * PLOT_HEIGHT);
  };
  if (!difference) {
    if (referenceTotal > 0) {
      addEnd(referenceName, referenceTotal, chart.referenceLine.at(-1)?.y ?? 1);
    }
    if (chart.projection && projectedCents !== null) {
      addEnd("Projected", projectedCents, chart.projection.at(-1)?.y ?? 1);
    }
    if (!partial && !upcoming) addEnd("Spent", current.at(-1) ?? 0, chart.end.y);
  }
  const half = END_LABEL_GAP / 2;
  const endLabels = spreadLabels(endYs, END_LABEL_GAP, half, PLOT_HEIGHT - half).map((y, i) => ({
    ...(ends[i] as Omit<EndLabel, "y">),
    y,
  }));
  const move = (e: PointerEvent<HTMLDivElement>) => {
    const box = e.currentTarget.getBoundingClientRect();
    if (steppable && box.width > 0) {
      onHover(hoverIndex((e.clientX - box.left) / box.width, length, first));
    }
  };
  const key = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.key === "Escape") return onHover(null);
    if (!steppable) return;
    if (e.key === " ") return e.preventDefault();
    const next = keyStep(e.key, hover ?? Math.max(last, first), length - 1, first);
    if (next === null) return;
    e.preventDefault();
    onHover(next);
  };
  const ahead = hover !== null && hover > last;
  const aheadLine = projectionLine ? scaled(projectionLine) : fullReference;
  const at =
    hover === null
      ? null
      : ahead
        ? ((projectionLine ? aheadLine[hover - last] : aheadLine[hover]) ?? null)
        : (fullLine[hover] ?? null);
  const refAt = hover === null ? undefined : reference[hover];
  const spentAt = hover === null || ahead ? null : (current[hover] ?? 0);
  const projectedAt = hover === null || !ahead ? null : (projection?.[hover - last] ?? null);
  const billsAt = hover === null || !bills ? null : (bills[hover] ?? 0);
  const tipRef = useRef<HTMLDivElement>(null);
  const [tipBox, setTipBox] = useState({ w: 0, h: 0 });
  useLayoutEffect(() => {
    const el = tipRef.current;
    if (el && (el.offsetWidth !== tipBox.w || el.offsetHeight !== tipBox.h))
      setTipBox({ w: el.offsetWidth, h: el.offsetHeight });
  });
  const clamp = (value: number, low: number, high: number) => Math.max(low, Math.min(high, value));
  const tipLeft = at ? clamp((at.x / W) * width - tipBox.w / 2, 0, width - tipBox.w) : 0;
  const tipTop = at
    ? clamp((at.y / H) * PLOT_HEIGHT - tipBox.h - TIP_LIFT, 0, PLOT_HEIGHT - tipBox.h)
    : 0;
  const shownIndex = Math.min(length - 1, Math.max(first, hover ?? last));
  return (
    <div className="spend-chart" data-end={current.at(-1) ?? 0}>
      <div
        ref={plotRef}
        className="spend-plot"
        role="slider"
        aria-valuemin={first}
        aria-valuemax={length - 1}
        aria-valuenow={shownIndex}
        aria-valuetext={hoverLabel(period, shownIndex)}
        tabIndex={steppable ? 0 : -1}
        aria-label="Spending by day. Arrow keys step through days"
        onPointerMove={move}
        onPointerDown={move}
        onPointerLeave={() => onHover(null)}
        onKeyDown={key}
        onBlur={() => onHover(null)}
      >
        <PlotFrame width={W} height={H} label={label} preserveAspectRatio="none">
          <defs>
            <linearGradient id="spend-fill" x1="0" x2="0" y1="0" y2="1">
              <stop offset="0" stopColor="var(--accent)" stopOpacity="0.18" />
              <stop offset="1" stopColor="var(--accent)" stopOpacity="0" />
            </linearGradient>
            <clipPath id="spend-clip">
              <rect x="0" y="0" width={W} height={H} />
            </clipPath>
          </defs>
          <g clipPath="url(#spend-clip)">
            {yTicks.map((t) => (
              <line
                key={t.cents}
                className={t.cents === 0 ? "spend-base" : "spend-grid"}
                x1="0"
                x2={W}
                y1={t.y * H}
                y2={t.y * H}
              />
            ))}
            {band ? <Area points={scaled(band)} bottom={zeroY * H} className="spend-band" /> : null}
            <Area
              points={line}
              bottom={zeroY * H}
              fill={difference ? undefined : "url(#spend-fill)"}
              className={difference ? "spend-gap-fill" : undefined}
            />
            {chart.shadeTone === null || difference
              ? null
              : gapSegments(line, referenceLine).map((g) => (
                  <Band
                    key={`${g.tone}-${g.upper[0]?.x}`}
                    upper={g.upper}
                    lower={g.lower}
                    className={`spend-shade ${g.tone}`}
                  />
                ))}
            {referenceLine.length > 0 ? (
              <ReferenceLine points={referenceLine} className="spend-ref" />
            ) : null}
            {projectionLine ? (
              <Line points={scaled(projectionLine)} className="spend-proj" />
            ) : null}
            {partial ? <TodayRule x={end.x * W} height={H} /> : null}
            {at ? <line className="spend-hover-rule" x1={at.x} x2={at.x} y1="0" y2={H} /> : null}
            <Line points={line} className="spend-line" />
          </g>
        </PlotFrame>
        <YTicks ticks={yTicks} />
        <XTicks ticks={xTicks} />
        {partial ? (
          <span className="spend-partial" style={{ left: `${end.x * 100}%` }}>
            Today
          </span>
        ) : null}
        <EndLabels labels={endLabels} />
        {difference ? (
          <>
            <span className="spend-side top">More than {versus}</span>
            <span className="spend-side bottom">Less than {versus}</span>
          </>
        ) : null}
        {upcoming ? null : <EndDot x={end.x} y={end.y} />}
        {at && hover !== null ? (
          <>
            <span
              className="spend-hover-dot"
              style={{ left: `${(at.x / W) * 100}%`, top: `${(at.y / H) * 100}%` }}
            />
            <div
              ref={tipRef}
              className="spend-tip"
              data-testid="spend-tip"
              style={{ left: tipLeft, top: tipTop }}
            >
              <div className="spend-tip-date">{hoverLabel(period, hover)}</div>
              {refAt !== undefined && difference && spentAt !== null ? (
                <div className="spend-tip-row">
                  <span>Difference</span>
                  <b className="num" data-cents={vsAverageCents(spentAt, refAt)}>
                    {formatSigned(vsAverageCents(spentAt, refAt))}
                  </b>
                </div>
              ) : null}
              {spentAt === null ? null : (
                <div className="spend-tip-row">
                  <span>Spent</span>
                  <b className="num">{formatNet(spentAt)}</b>
                </div>
              )}
              {projectedAt === null ? null : (
                <div className="spend-tip-row">
                  <span>Projected</span>
                  <b className="num">{formatNet(projectedAt)}</b>
                </div>
              )}
              {refAt === undefined ? null : (
                <div className="spend-tip-row">
                  <span>{referenceName}</span>
                  <b className="num">{formatNet(refAt)}</b>
                </div>
              )}
              {refAt !== undefined && !difference && spentAt !== null ? (
                <div className="spend-tip-row">
                  <span>Difference</span>
                  <b className="num" data-cents={vsAverageCents(spentAt, refAt)}>
                    {formatSigned(vsAverageCents(spentAt, refAt))}
                  </b>
                </div>
              ) : null}
              {billsAt === null ? null : (
                <div className="spend-tip-row">
                  <span>Bills so far</span>
                  <b className="num">{formatNet(billsAt)}</b>
                </div>
              )}
            </div>
          </>
        ) : null}
        {partial && hover === null && !difference && period.kind !== "day" ? (
          <span
            className={`spend-spent ${end.x < 0.2 ? "start" : ""}`}
            style={{ left: `${end.x * 100}%`, top: `${end.y * 100}%` }}
          >
            Spent {formatNet(current.at(-1) ?? 0)}
          </span>
        ) : null}
      </div>
    </div>
  );
};
