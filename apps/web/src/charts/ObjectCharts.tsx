import { addDays, monthEnd, type PaceStatus, type SavedPoint } from "@finances/core";
import { type KeyboardEvent, type PointerEvent, useState } from "react";
import { monthLabel } from "../lib/dates.ts";
import { pointsPath } from "./path.ts";

const W = 600;
const H = 120;
const PAD = 8;
const MAX_RANGE_DAYS = 1826;
const STATUS_LABEL = {
  ahead: "ahead of the planned pace",
  behind: "behind the planned pace",
} as const;

export interface Scrub {
  label: string;
  cents: number;
}

const day = (date: string): number => Date.parse(`${date}T00:00:00Z`) / 86_400_000;

const along = (line: SavedPoint[], at: number): number => {
  const [from, to] = line;
  if (!from || !to) return 0;
  const span = day(to.date) - day(from.date);
  const t = span === 0 ? 0 : (at - day(from.date)) / span;
  return from.cents + (to.cents - from.cents) * Math.min(Math.max(t, 0), 1);
};

export const SavedChart = ({
  saved,
  pace,
  projected,
  status,
  targetMonth,
  onScrub,
}: {
  saved: SavedPoint[];
  pace: SavedPoint[];
  projected: SavedPoint | null;
  status: PaceStatus | null;
  targetMonth: string | undefined;
  onScrub: (scrub: Scrub | null) => void;
}) => {
  const [index, setIndex] = useState<number | null>(null);
  const today = saved.at(-1)?.date ?? "";
  const finish = pace.at(-1);
  const start = saved[0]?.date ?? today;
  const cap = addDays(start, MAX_RANGE_DAYS);
  const target = targetMonth ? monthEnd(targetMonth) : "";
  const farthest = [today, projected?.date ?? "", finish?.date ?? "", target].reduce((m, d) =>
    d > m ? d : m,
  );
  const endDate = farthest < cap ? farthest : cap;
  const first = day(start);
  const span = Math.max(day(endDate) - first, 1);
  const paceAt = (date: string) => along(pace, day(date));
  const paceEnd = pace.length > 1 ? paceAt(endDate) : null;
  const values = [
    ...saved.map((p) => p.cents),
    ...(paceEnd === null ? [] : [paceEnd, paceAt(today)]),
    ...(projected ? [projected.cents] : []),
  ];
  const low = Math.min(...values);
  const top = Math.max(...values, low + 1);
  const x = (date: string) => PAD + ((day(date) - first) / span) * (W - 2 * PAD);
  const y = (cents: number) => H - 4 - ((cents - low) / (top - low)) * (H - 8);
  const pt = (date: string, cents: number) => ({ x: x(date), y: y(cents) });
  const savedPts = saved.map((p) => pt(p.date, p.cents));
  const paceStop =
    finish && finish.date <= endDate ? finish : { date: endDate, cents: paceEnd ?? 0 };
  const paceStart = pt(pace[0]?.date ?? today, pace[0]?.cents ?? 0);
  const paceClamped = finish && finish.date < endDate ? [pt(endDate, finish.cents)] : [];
  const pacePts =
    paceEnd === null ? [] : [paceStart, pt(paceStop.date, paceStop.cents), ...paceClamped];
  const shade =
    paceEnd === null || saved.length < 2
      ? ""
      : `${pointsPath([...savedPts, ...saved.toReversed().map((p) => pt(p.date, paceAt(p.date)))])}Z`;
  const end = saved.at(-1);
  const lands = projected ?? finish;
  const landed = lands && lands.date <= endDate ? lands : null;
  const todayPoint = saved.at(-1);
  const projectionPts =
    projected && todayPoint && projected.date <= endDate
      ? [pt(todayPoint.date, todayPoint.cents), pt(projected.date, projected.cents)]
      : [];
  const label = `Saved over time${status ? `, ${STATUS_LABEL[status]}` : ""}`;
  const pick = (i: number | null) => {
    setIndex(i);
    const p = i === null ? undefined : saved[i];
    onScrub(p ? { label: monthLabel(p.date.slice(0, 7)), cents: p.cents } : null);
  };
  const move = (e: PointerEvent<HTMLDivElement>) => {
    const box = e.currentTarget.getBoundingClientRect();
    if (box.width === 0) return;
    const at = first + ((e.clientX - box.left) / box.width) * span;
    let best = 0;
    saved.forEach((p, i) => {
      if (Math.abs(day(p.date) - at) < Math.abs(day(saved[best]?.date ?? p.date) - at)) best = i;
    });
    pick(best);
  };
  const key = (e: KeyboardEvent) => {
    if (e.key === "Escape") return pick(null);
    const step = e.key === "ArrowLeft" ? -1 : e.key === "ArrowRight" ? 1 : 0;
    if (!step) return;
    e.preventDefault();
    pick(Math.min(saved.length - 1, Math.max(0, (index ?? saved.length - 1) + step)));
  };
  const marker = index === null ? end : saved[index];
  const dates = [saved[0]?.date ?? today, endDate];
  return (
    <div className="obj-chart" data-status={status ?? "none"}>
      <div
        className="obj-saved"
        role="slider"
        tabIndex={saved.length > 1 ? 0 : -1}
        aria-label={label}
        aria-valuemin={0}
        aria-valuemax={saved.length - 1}
        aria-valuenow={index ?? saved.length - 1}
        aria-valuetext={label}
        onPointerMove={move}
        onPointerDown={move}
        onPointerLeave={() => pick(null)}
        onKeyDown={key}
        onBlur={() => pick(null)}
      >
        <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" aria-hidden="true">
          {shade ? <path className="obj-shade" d={shade} /> : null}
          {pacePts.length > 1 ? (
            <path className="obj-pace" d={pointsPath(pacePts)} fill="none" />
          ) : null}
          {projectionPts.length > 1 ? (
            <path className="obj-projection" d={pointsPath(projectionPts)} fill="none" />
          ) : null}
          {saved.length > 1 ? (
            <path className="obj-saved-line" d={pointsPath(savedPts)} fill="none" />
          ) : null}
        </svg>
        {landed ? (
          <span
            className="obj-target"
            data-testid="goal-target"
            style={{
              left: `${(x(landed.date) / W) * 100}%`,
              top: `${(y(landed.cents) / H) * 100}%`,
            }}
          />
        ) : null}
        {marker ? (
          <span
            className="obj-dot"
            style={{
              left: `${(x(marker.date) / W) * 100}%`,
              top: `${(y(marker.cents) / H) * 100}%`,
            }}
          />
        ) : null}
      </div>
      <div className="obj-axis small muted">
        <span>{monthLabel(dates[0]?.slice(0, 7) ?? "")}</span>
        <span>{monthLabel(dates[1]?.slice(0, 7) ?? "")}</span>
      </div>
    </div>
  );
};
