import { gapChart, gapSeries, heldAxis, type Period, paceChart } from "@finances/core";
import {
  type KeyboardEvent,
  type PointerEvent,
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { useData } from "../data.tsx";
import { indexTicks, spreadLabels } from "../lib/chartMath.ts";
import { formatNet, formatSigned } from "../lib/format.ts";
import { heroGap, type SpendingChart } from "../lib/hero.ts";
import { hoverIndex, hoverLabel, keyStep, tickLabel } from "../lib/heroHover.ts";
import { leaveRef } from "../lib/motion.ts";
import { EndDot } from "./EndDot.tsx";
import { Line, ReferenceLine, TodayRule } from "./Marks.tsx";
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
  first,
  planCents,
  reserveCents,
  note,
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
  first: number;
  planCents: number | null;
  reserveCents: number | null;
  note: string | null;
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
  const axis = heldAxis([...current, ...(projection ?? [])], reference, reserveCents, planCents);
  const chart = paceChart({ current, reference, projection, axis, planCents });
  const referenceTotal = reference.at(-1) ?? 0;
  const fullLine = scaled(difference ? flat.line : chart.line);
  const line = fullLine.slice(from);
  const fullReference = difference ? [] : scaled(chart.referenceLine);
  const referenceLine = fullReference.slice(from);
  const projectionLine = difference ? flat.projection : chart.projection;
  const end = difference ? flat.end : chart.end;
  const zeroY = difference ? 0.5 : chart.zero;
  const xTicks = indexTicks(
    length - 1,
    Math.max(2, Math.min(MAX_X_TICKS, Math.floor(width / TICK_SPACING))),
  ).map((i) => ({
    x: i / (length - 1),
    label: tickLabel(period, i),
  }));
  const ends: Omit<EndLabel, "y">[] = [];
  const endYs: number[] = [];
  const plans = new Set<string>();
  const waiting = new Set<string>();
  const addEnd = (name: string, cents: number, y: number) => {
    ends.push({ name, cents });
    endYs.push(y * PLOT_HEIGHT);
  };
  if (!difference) {
    if (referenceTotal > 0) {
      addEnd(referenceName, referenceTotal, chart.referenceLine.at(-1)?.y ?? 1);
    } else if (reference.length === 0 && reserveCents !== null && reserveCents > 0) {
      const to = paceChart({ current, reference: [reserveCents], projection, axis, planCents });
      addEnd(referenceName, reserveCents, to.referenceLine[0]?.y ?? 1);
      waiting.add(referenceName);
    }
    if (chart.projection && projectedCents !== null) {
      addEnd("Projected", projectedCents, chart.projection.at(-1)?.y ?? 1);
    }
    if (!partial && !upcoming) addEnd("Spent", current.at(-1) ?? 0, chart.end.y);
    if (planCents !== null && chart.planY !== null) {
      addEnd("Plan", planCents, chart.planY);
      plans.add("Plan");
    }
  }
  const half = END_LABEL_GAP / 2;
  const endLabels = spreadLabels(endYs, END_LABEL_GAP, half, PLOT_HEIGHT - half)
    .map((y, i) => ({
      ...(ends[i] as Omit<EndLabel, "y">),
      ...(plans.has(ends[i]?.name ?? "") ? { plan: true } : {}),
      y,
    }))
    .filter((l) => !waiting.has(l.name));
  const move = (e: PointerEvent<HTMLDivElement>) => {
    const box = e.currentTarget.getBoundingClientRect();
    if (steppable && box.width > 0) {
      onHover(hoverIndex((e.clientX - box.left) / box.width, length, first));
    }
  };
  const down = (e: PointerEvent<HTMLDivElement>) => {
    const box = e.currentTarget.getBoundingClientRect();
    const tapped = hoverIndex((e.clientX - box.left) / box.width, length, first);
    if (e.pointerType !== "mouse" && tapped === hover) onHover(null);
    else move(e);
  };
  const pinned = hover !== null;
  useEffect(() => {
    const plot = plotRef.current;
    if (!pinned || !plot) return;
    const away = (e: globalThis.PointerEvent) => {
      if (e.pointerType !== "mouse" && !plot.contains(e.target as Node)) onHover(null);
    };
    document.addEventListener("pointerdown", away);
    return () => document.removeEventListener("pointerdown", away);
  }, [pinned, onHover, plotRef]);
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
  const tipReferenceName =
    !upcoming && referenceName.startsWith("Avg ") ? "Avg to date" : referenceName;
  const tipRef = useRef<HTMLDivElement | null>(null);
  const attachTip = useCallback((el: HTMLDivElement | null) => {
    tipRef.current = el;
    return leaveRef(el);
  }, []);
  const [tipBox, setTipBox] = useState({ w: 0, h: 0 });
  useLayoutEffect(() => {
    const el = tipRef.current;
    if (el && (el.offsetWidth !== tipBox.w || el.offsetHeight !== tipBox.h))
      setTipBox({ w: el.offsetWidth, h: el.offsetHeight });
  });
  const clamp = (value: number, low: number, high: number) => Math.max(low, Math.min(high, value));
  const pointX = at ? (at.x / W) * width : 0;
  const pointY = at ? (at.y / H) * PLOT_HEIGHT : 0;
  const fitsAbove = pointY - tipBox.h - TIP_LIFT >= 0;
  const fitsBelow = pointY + TIP_LIFT + tipBox.h <= PLOT_HEIGHT;
  const beside = at && !fitsAbove && !fitsBelow;
  const flipLeft = pointX + TIP_LIFT + tipBox.w > width;
  const tipLeft = !at
    ? 0
    : beside
      ? clamp(flipLeft ? pointX - TIP_LIFT - tipBox.w : pointX + TIP_LIFT, 0, width - tipBox.w)
      : clamp(pointX - tipBox.w / 2, 0, width - tipBox.w);
  const tipTop = !at
    ? 0
    : beside
      ? clamp(pointY - tipBox.h / 2, 0, PLOT_HEIGHT - tipBox.h)
      : fitsAbove
        ? pointY - tipBox.h - TIP_LIFT
        : pointY + TIP_LIFT;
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
        onPointerDown={down}
        onPointerLeave={(e) => e.pointerType === "mouse" && onHover(null)}
        onKeyDown={key}
        onBlur={() => onHover(null)}
      >
        <PlotFrame width={W} height={H} label={label} preserveAspectRatio="none">
          <defs>
            <clipPath id="spend-clip">
              <rect x="0" y="0" width={W} height={H} />
            </clipPath>
          </defs>
          <g clipPath="url(#spend-clip)">
            {difference
              ? null
              : chart.ticks.map((t) => (
                  <line
                    key={t.cents}
                    className="spend-grid"
                    x1="0"
                    x2={W}
                    y1={t.y * H}
                    y2={t.y * H}
                  />
                ))}
            {chart.planY !== null && !difference ? (
              <line
                className="spend-plan-line"
                x1="0"
                x2={W}
                y1={chart.planY * H}
                y2={chart.planY * H}
              />
            ) : null}
            <line className="spend-base" x1="0" x2={W} y1={zeroY * H} y2={zeroY * H} />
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
        {difference ? null : <YTicks ticks={chart.ticks} />}
        <XTicks ticks={xTicks} />
        {partial ? (
          <span className="spend-partial" style={{ left: `${end.x * 100}%` }}>
            Today
          </span>
        ) : null}
        <EndLabels labels={endLabels} />
        {note ? (
          <span className="spend-note" role="alert">
            {note}
          </span>
        ) : null}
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
              style={{
                left: `${(at.x / W) * 100}%`,
                top: `${(at.y / H) * 100}%`,
              }}
            />
            <div
              ref={attachTip}
              className="spend-tip"
              data-testid="spend-tip"
              style={{ left: tipLeft, top: tipTop }}
            >
              <div className="spend-tip-date">{hoverLabel(period, hover)}</div>
              {refAt !== undefined && difference && spentAt !== null ? (
                <div className="spend-tip-row">
                  <span>Difference</span>
                  <b className="num" data-cents={heroGap(spentAt, refAt)}>
                    {formatSigned(heroGap(spentAt, refAt))}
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
                  <span>{tipReferenceName}</span>
                  <b className="num">{formatNet(refAt)}</b>
                </div>
              )}
              {refAt !== undefined && !difference && spentAt !== null ? (
                <div className="spend-tip-row">
                  <span>Difference</span>
                  <b className="num" data-cents={heroGap(spentAt, refAt)}>
                    {formatSigned(heroGap(spentAt, refAt))}
                  </b>
                </div>
              ) : null}
            </div>
          </>
        ) : null}
      </div>
    </div>
  );
};
