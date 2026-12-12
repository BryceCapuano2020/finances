import { addDays, daysBetween } from "@finances/core";
import { paddedExtent } from "./chartMath.ts";
import type { SeriesPoint } from "./networth.ts";

export interface Scale {
  width: number;
  height: number;
  first: string;
  span: number;
  domain: [number, number];
  x: (date: string) => number;
  y: (cents: number) => number;
}

export const makeScale = (
  series: SeriesPoint[],
  size: { width: number; height: number },
): Scale => {
  const first = series[0]?.date ?? "";
  const last = series.at(-1)?.date ?? first;
  const span = first ? daysBetween(first, last) : 0;
  const [lo, hi] = paddedExtent(series.map((p) => p.cents));
  return {
    ...size,
    first,
    span,
    domain: [lo, hi],
    x: (date) => (span === 0 ? size.width / 2 : (daysBetween(first, date) / span) * size.width),
    y: (cents) => size.height - ((cents - lo) / (hi - lo)) * size.height,
  };
};

const vertex = (p: SeriesPoint, i: number, s: Scale): string =>
  `${i ? "L" : "M"}${s.x(p.date).toFixed(2)} ${s.y(p.cents).toFixed(2)}`;

export const linePath = (series: SeriesPoint[], s: Scale): string =>
  series.map((p, i) => vertex(p, i, s)).join(" ");

const edge = (x: number): string => (Number.isInteger(x) ? String(x) : x.toFixed(2));

export const areaPath = (series: SeriesPoint[], s: Scale): string => {
  const first = series[0];
  const last = series.at(-1);
  const right = last ? s.x(last.date) : s.width;
  const left = first ? s.x(first.date) : 0;
  return `${linePath(series, s)} L${edge(right)} ${s.height} L${edge(left)} ${s.height} Z`;
};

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

export const gridlines = (s: Scale, count: number): { cents: number; y: number }[] =>
  Array.from({ length: count }, (_, i) => {
    const cents = s.domain[1] - (i * (s.domain[1] - s.domain[0])) / (count - 1);
    return { cents, y: s.y(cents) };
  });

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
