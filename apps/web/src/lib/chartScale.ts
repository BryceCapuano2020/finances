import { addDays, daysBetween, niceTicks, valueAxis } from "@finances/core";
import type { SeriesPoint } from "./networth.ts";

export interface Scale {
  width: number;
  height: number;
  first: string;
  span: number;
  domain: [number, number];
  step: number;
  ticks: number[];
  x: (date: string) => number;
  y: (cents: number) => number;
}

export const makeScale = (
  series: SeriesPoint[],
  size: { width: number; height: number },
  options: { zero?: boolean } = {},
): Scale => {
  const first = series[0]?.date ?? "";
  const last = series.at(-1)?.date ?? first;
  const span = first ? daysBetween(first, last) : 0;
  const values = series.map((p) => p.cents);
  const axis = valueAxis(values, options);
  return {
    ...size,
    first,
    span,
    domain: [axis.lo, axis.hi],
    step: axis.step,
    ticks: axis.ticks,
    x: (date) => (span === 0 ? size.width / 2 : (daysBetween(first, date) / span) * size.width),
    y: (cents) => {
      const up = axis.position(cents);
      return size.height - up * size.height;
    },
  };
};

export const project = (series: SeriesPoint[], s: Scale): { x: number; y: number }[] =>
  series.map((p) => ({ x: s.x(p.date), y: s.y(p.cents) }));

export const timeTicks = (
  series: SeriesPoint[],
  s: Scale,
  count: number,
): { date: string; x: number }[] => {
  if (series.length === 0) return [];
  if (s.span === 0 || count < 2) return [{ date: s.first, x: s.x(s.first) }];
  return Array.from({ length: count }, (_, i) => {
    const date = addDays(s.first, Math.round((i * s.span) / (count - 1)));
    return { date, x: s.x(date) };
  });
};

const TICK_CHAR_PX = 6.6;
const TICK_GAP = 8;

/** How many date labels fit: end labels are edge-anchored, so a middle label needs 1.5 label widths. */
export const fitTickCount = (max: number, plotWidth: number, label: string): number => {
  const labelPx = label.length * TICK_CHAR_PX;
  let count = max;
  while (count > 2 && plotWidth / (count - 1) < 1.5 * labelPx + TICK_GAP) count--;
  return count === 2 && plotWidth < 2 * labelPx + TICK_GAP ? 1 : count;
};

export const gridlines = (s: Scale): { cents: number; y: number }[] =>
  s.ticks.map((cents) => ({ cents, y: s.y(cents) })).reverse();

export const nearestByTime = (series: SeriesPoint[], s: Scale, x: number): number => {
  let best = 0;
  let bestGap = Number.POSITIVE_INFINITY;
  series.forEach((p, i) => {
    const gap = Math.abs(s.x(p.date) - x);
    if (gap <= bestGap) {
      best = i;
      bestGap = gap;
    }
  });
  return best;
};

export const axisTicks = (top: number, count = 3): number[] =>
  niceTicks(top, count).filter((cents) => cents <= top);
