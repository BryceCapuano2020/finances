import type { PaceStatus, SavedPoint } from "@finances/core";
import { useState } from "react";
import { StripTip, type TipAnchor } from "../components/StripTip.tsx";
import { usePhone } from "../hooks/usePhone.ts";
import { monthLabel } from "../lib/dates.ts";
import { formatDollars } from "../lib/format.ts";
import { pointsPath } from "./path.ts";

export interface Bar {
  key: string;
  label: string;
  initial: string;
  cents: number;
}

export const BarsChart = ({ bars, label }: { bars: Bar[]; label: string }) => {
  const [tip, setTip] = useState<{ text: string; anchor: TipAnchor } | null>(null);
  const phone = usePhone();
  const top = Math.max(...bars.map((b) => b.cents), 1);
  const summary = bars.map((b) => `${b.label} ${formatDollars(b.cents)}`).join(", ");
  const show = (bar: Bar, el: HTMLElement) => {
    const fill =
      el.querySelector(".obj-bar-fill")?.getBoundingClientRect() ?? el.getBoundingClientRect();
    setTip({
      text: `${bar.label} ${formatDollars(bar.cents)}`,
      anchor: { x: fill.left + fill.width / 2, y: fill.top },
    });
  };
  return (
    <div className="obj-chart">
      <div
        className="obj-bars"
        role="img"
        aria-label={`${label}: ${summary}`}
        onPointerLeave={() => setTip(null)}
      >
        {bars.map((b) => {
          const inner = (
            <>
              <span className="obj-bar-fill" style={{ height: `${(b.cents / top) * 100}%` }} />
              <span className="obj-bar-label small muted">{b.initial}</span>
            </>
          );
          return phone ? (
            <span key={b.key} className="obj-bar" data-cents={b.cents}>
              {inner}
            </span>
          ) : (
            <button
              type="button"
              key={b.key}
              className="obj-bar"
              data-cents={b.cents}
              onPointerEnter={(e) => show(b, e.currentTarget)}
              onFocus={(e) => show(b, e.currentTarget)}
              onBlur={() => setTip(null)}
            >
              {inner}
            </button>
          );
        })}
      </div>
      {tip ? (
        <StripTip
          text={tip.text}
          anchor={tip.anchor}
          bounds={new DOMRect(0, 0, window.innerWidth, window.innerHeight)}
        />
      ) : null}
    </div>
  );
};

const W = 600;
const H = 100;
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
}: {
  saved: SavedPoint[];
  pace: SavedPoint[];
  status: PaceStatus | null;
}) => {
  const all = [...saved, ...pace];
  const first = Math.min(...all.map((p) => day(p.date)));
  const span = Math.max(Math.max(...all.map((p) => day(p.date))) - first, 1);
  const low = Math.min(...all.map((p) => p.cents));
  const top = Math.max(...all.map((p) => p.cents), low + 1);
  const x = (p: SavedPoint) => PAD + ((day(p.date) - first) / span) * (W - 2 * PAD);
  const y = (p: SavedPoint) => H - 4 - ((p.cents - low) / (top - low)) * (H - 8);
  const path = (points: SavedPoint[]) => pointsPath(points.map((p) => ({ x: x(p), y: y(p) })));
  const end = saved.at(-1);
  const dates = all.map((p) => p.date).sort();
  const label = `Saved over time${status ? `, ${STATUS_LABEL[status]}` : ""}`;
  return (
    <div className="obj-chart" data-status={status ?? "none"}>
      <div className="obj-saved">
        <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" role="img" aria-label={label}>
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
      <div className="obj-axis small muted">
        <span>{monthLabel((dates[0] ?? "").slice(0, 7))}</span>
        <span>{monthLabel((dates.at(-1) ?? "").slice(0, 7))}</span>
      </div>
    </div>
  );
};
