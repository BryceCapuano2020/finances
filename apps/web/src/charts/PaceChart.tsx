import { formatDollars } from "@finances/core";
import { useData } from "../data.tsx";
import { usePeriod } from "../hooks/usePeriod.ts";
import { shortDate } from "../lib/dates.ts";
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
  projectedCents,
  referenceName,
  label,
}: {
  current: number[];
  reference: number[];
  projectedCents: number | null;
  referenceName: string;
  label: string;
}) => {
  const { today } = useData();
  const [period] = usePeriod();
  const partial = period.start <= today && today <= period.end;
  const chart = spendChart({ current, reference, projectedCents });
  const referenceTotal = reference.at(-1) ?? 0;
  const line = scaled(chart.line);
  const referenceLine = scaled(chart.referenceLine);
  return (
    <div className="spend-chart" data-end={current.at(-1) ?? 0}>
      <div className="spend-plot">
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
          <Line points={line} className="spend-line" />
        </PlotFrame>
        <EndDot x={chart.end.x} y={chart.end.y} />
        {partial ? (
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
