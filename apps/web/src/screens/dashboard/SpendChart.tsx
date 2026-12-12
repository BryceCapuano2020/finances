import { formatDollars } from "@finances/core";
import { type Point, spendChart } from "../../lib/spendChart.ts";

const W = 1000;
const H = 100;

const path = (points: Point[]): string =>
  points
    .map((p, i) => `${i === 0 ? "M" : "L"}${(p.x * W).toFixed(1)} ${(p.y * H).toFixed(1)}`)
    .join(" ");

const area = (points: Point[]): string =>
  points.length === 0
    ? ""
    : `${path(points)} L${((points.at(-1)?.x ?? 0) * W).toFixed(1)} ${H} L0 ${H}Z`;

export const SpendChart = ({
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
  const chart = spendChart({ current, reference, projectedCents });
  const referenceTotal = reference.at(-1) ?? 0;
  const shade =
    chart.shadeTone === null
      ? ""
      : `${path(chart.line)} L${[...chart.referenceLine.slice(0, chart.line.length)]
          .reverse()
          .map((p) => `${(p.x * W).toFixed(1)} ${(p.y * H).toFixed(1)}`)
          .join(" L")}Z`;
  return (
    <div className="spend-chart" data-end={current.at(-1) ?? 0}>
      <div className="spend-plot">
        <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" role="img" aria-label={label}>
          <defs>
            <linearGradient id="spend-fill" x1="0" x2="0" y1="0" y2="1">
              <stop offset="0" stopColor="var(--accent)" stopOpacity="0.18" />
              <stop offset="1" stopColor="var(--accent)" stopOpacity="0" />
            </linearGradient>
          </defs>
          <path d={area(chart.line)} fill="url(#spend-fill)" stroke="none" />
          {shade ? (
            <path className={`spend-shade ${chart.shadeTone}`} d={shade} stroke="none" />
          ) : null}
          {chart.referenceLine.length > 0 ? (
            <path className="spend-ref" d={path(chart.referenceLine)} fill="none" />
          ) : null}
          {chart.projection ? (
            <path className="spend-proj" d={path(chart.projection)} fill="none" />
          ) : null}
          <line className="spend-today" x1={chart.end.x * W} x2={chart.end.x * W} y1="0" y2={H} />
          <path className="spend-line" d={path(chart.line)} fill="none" />
        </svg>
        <span
          className="spend-halo"
          style={{ left: `${chart.end.x * 100}%`, top: `${chart.end.y * 100}%` }}
        >
          <span className="spend-dot" />
        </span>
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
