import type { PaceStatus, SavedPoint } from "@finances/core";
import { useState } from "react";
import { formatDollars } from "../lib/format.ts";
import { pointsPath } from "./path.ts";

export interface Bar {
  key: string;
  label: string;
  initial: string;
  cents: number;
}

export const BarsChart = ({ bars, label }: { bars: Bar[]; label: string }) => {
  const [hover, setHover] = useState<number | null>(null);
  const top = Math.max(...bars.map((b) => b.cents), 1);
  const shown = hover === null ? null : bars[hover];
  const summary = bars.map((b) => `${b.label} ${formatDollars(b.cents)}`).join(", ");
  return (
    <div className="obj-chart">
      <div className="obj-readout num" aria-hidden="true">
        {shown ? `${shown.label} ${formatDollars(shown.cents)}` : ""}
      </div>
      <div
        className="obj-bars"
        role="img"
        aria-label={`${label}: ${summary}`}
        onPointerLeave={() => setHover(null)}
      >
        {bars.map((b, i) => (
          <span
            key={b.key}
            className="obj-bar"
            data-cents={b.cents}
            title={`${b.label} ${formatDollars(b.cents)}`}
            onPointerEnter={() => setHover(i)}
          >
            <span className="obj-bar-fill" style={{ height: `${(b.cents / top) * 100}%` }} />
            <span className="obj-bar-label small muted">{b.initial}</span>
          </span>
        ))}
      </div>
    </div>
  );
};

const W = 600;
const H = 140;
const PAD = 8;
const STATUS_LABEL = {
  ahead: "ahead of the planned pace",
  behind: "behind the planned pace",
} as const;

const day = (date: string): number => Date.parse(`${date}T00:00:00Z`) / 86_400_000;

export const SavedChart = ({
  saved,
  pace,
  status,
  targetCents,
}: {
  saved: SavedPoint[];
  pace: SavedPoint[];
  status: PaceStatus | null;
  targetCents: number;
}) => {
  const all = [...saved, ...pace];
  const first = Math.min(...all.map((p) => day(p.date)));
  const span = Math.max(Math.max(...all.map((p) => day(p.date))) - first, 1);
  const top = Math.max(...all.map((p) => p.cents), targetCents * 0.05, 1);
  const x = (p: SavedPoint) => PAD + ((day(p.date) - first) / span) * (W - 2 * PAD);
  const y = (p: SavedPoint) => H - (p.cents / top) * (H - 8) - 4;
  const path = (points: SavedPoint[]) => pointsPath(points.map((p) => ({ x: x(p), y: y(p) })));
  const end = saved.at(-1);
  const label = `Saved over time${status ? `, ${STATUS_LABEL[status]}` : ""}`;
  return (
    <div className="obj-chart" data-status={status ?? "none"}>
      <div className="obj-saved">
        <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" role="img" aria-label={label}>
          <line className="obj-base" x1="0" x2={W} y1={H - 4} y2={H - 4} />
          {pace.length > 1 ? <path className="obj-pace" d={path(pace)} fill="none" /> : null}
          {saved.length > 1 ? (
            <path className="obj-saved-line" d={path(saved)} fill="none" />
          ) : null}
        </svg>
        {end ? (
          <span
            className="obj-dot"
            style={{ left: `${(x(end) / W) * 100}%`, top: `${(y(end) / H) * 100}%` }}
          />
        ) : null}
      </div>
    </div>
  );
};
