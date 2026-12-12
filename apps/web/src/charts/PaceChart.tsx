import { formatDollars, type Period } from "@finances/core";
import type { KeyboardEvent, PointerEvent } from "react";
import { useData } from "../data.tsx";
import { shortDate } from "../lib/dates.ts";
import { hoverIndex, hoverLabel, stepIndex } from "../lib/heroHover.ts";
import { spendChart } from "../lib/spendChart.ts";
import { EndDot } from "./EndDot.tsx";
import { gapSegments } from "./gapSegments.ts";
import { Area, Band, Line, ReferenceLine, TodayRule } from "./Marks.tsx";
import { PlotFrame } from "./PlotFrame.tsx";
import type { Pt } from "./path.ts";

const W = 1000;
const H = 100;

const scaled = (points: Pt[]): Pt[] => points.map((p) => ({ x: p.x * W, y: p.y * H }));

export const PaceChart = ({
  current,
  reference,
  projection,
  period,
  hover,
  onHover,
  referenceName,
  label,
}: {
  current: number[];
  reference: number[];
  projection: number[] | null;
  period: Period;
  hover: number | null;
  onHover: (index: number | null) => void;
  referenceName: string;
  label: string;
}) => {
  const { today } = useData();
  const last = current.length - 1;
  const projectedCents = projection?.at(-1) ?? null;
  const partial = period.start <= today && today <= period.end;
  const chart = spendChart({ current, reference, projection });
  const referenceTotal = reference.at(-1) ?? 0;
  const line = scaled(chart.line);
  const referenceLine = scaled(chart.referenceLine);
  const length = Math.max(reference.length, current.length, 2);
  const move = (e: PointerEvent<HTMLDivElement>) => {
    const box = e.currentTarget.getBoundingClientRect();
    if (last >= 1 && box.width > 0) {
      onHover(hoverIndex((e.clientX - box.left) / box.width, length, last));
    }
  };
  const key = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.key === "Escape") return onHover(null);
    const step = e.key === "ArrowLeft" ? -1 : e.key === "ArrowRight" ? 1 : 0;
    if (step === 0 || last < 1) return;
    e.preventDefault();
    onHover(stepIndex(hover, step, last));
  };
  const at = hover === null ? null : (line[hover] ?? null);
  const refAt = hover === null ? undefined : reference[hover];
  const edge = at === null ? "mid" : at.x < 0.25 * W ? "start" : at.x > 0.75 * W ? "end" : "mid";
  return (
    <div className="spend-chart" data-end={current.at(-1) ?? 0}>
      <div
        className="spend-plot"
        role="slider"
        aria-valuemin={1}
        aria-valuemax={Math.max(last, 1)}
        aria-valuenow={hover ?? Math.max(last, 1)}
        aria-valuetext={hoverLabel(period, hover ?? Math.max(last, 1))}
        tabIndex={0}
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
          </defs>
          <Area points={line} bottom={H} fill="url(#spend-fill)" />
          {chart.shadeTone === null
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
          {chart.projection ? (
            <Line points={scaled(chart.projection)} className="spend-proj" />
          ) : null}
          <TodayRule x={chart.end.x * W} height={H} />
          {at ? <line className="spend-hover-rule" x1={at.x} x2={at.x} y1="0" y2={H} /> : null}
          <Line points={line} className="spend-line" />
        </PlotFrame>
        <EndDot x={chart.end.x} y={chart.end.y} />
        {at && hover !== null ? (
          <>
            <span
              className="spend-hover-dot"
              style={{ left: `${(at.x / W) * 100}%`, top: `${(at.y / H) * 100}%` }}
            />
            <div
              className={`spend-tip ${edge}`}
              data-testid="spend-tip"
              style={{ left: `${(at.x / W) * 100}%` }}
            >
              <div className="spend-tip-date">{hoverLabel(period, hover)}</div>
              <div className="spend-tip-row">
                <span>Spent</span>
                <b className="num">{formatDollars(current[hover] ?? 0)}</b>
              </div>
              {refAt === undefined ? null : (
                <div className="spend-tip-row">
                  <span>{referenceName}</span>
                  <b className="num">{formatDollars(refAt)}</b>
                </div>
              )}
            </div>
          </>
        ) : null}
        {partial && hover === null ? (
          <span
            className="spend-partial"
            style={{ left: `${chart.end.x * 100}%`, top: `${chart.end.y * 100}%` }}
          >
            {shortDate(today)}, partial
          </span>
        ) : null}
      </div>
      <div className="spend-key">
        {referenceTotal > 0 ? (
          <span>
            <i className="key-dash" aria-hidden="true" />
            {referenceName} <b className="num">{formatDollars(referenceTotal)}</b>
          </span>
        ) : null}
        {projectedCents === null ? null : (
          <span>
            <i className="key-dot" aria-hidden="true" />
            Projected <b className="num">{formatDollars(projectedCents)}</b>
          </span>
        )}
      </div>
    </div>
  );
};
