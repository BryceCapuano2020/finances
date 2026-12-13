import { addDays, daysBetween, niceTicks } from "@finances/core";
import { paddedExtent } from "./chartMath.ts";
import type { SeriesPoint } from "./networth.ts";

export interface Scale {
  width: number;
  height: number;
  first: string;
  span: number;
  domain: [number, number];
  step: number;
  x: (date: string) => number;
  y: (cents: number) => number;
}

const ZERO_TICKS = 3;

const stepFor = (span: number): number => niceTicks(span, ZERO_TICKS)[1] ?? span;

const flowDomain = (values: number[]): [number, number, number] => {
  const min = Math.min(0, ...values);
  const max = Math.max(1, ...values);
  const step = stepFor(max - min);
  return [Math.floor(min / step) * step, Math.ceil(max / step) * step, step];
};

const padded = (values: number[]): [number, number, number] => {
  const [lo, hi] = paddedExtent(values);
  return [lo, hi, stepFor(hi - lo)];
};

export const makeScale = (
  series: SeriesPoint[],
  size: { width: number; height: number },
  options: { zero?: boolean } = {},
): Scale => {
  const first = series[0]?.date ?? "";
  const last = series.at(-1)?.date ?? first;
  const span = first ? daysBetween(first, last) : 0;
  const values = series.map((p) => p.cents);
  const [lo, hi, step] = options.zero ? flowDomain(values) : padded(values);
  return {
    ...size,
    first,
    span,
    domain: [lo, hi],
    step,
    x: (date) => (span === 0 ? size.width / 2 : (daysBetween(first, date) / span) * size.width),
    y: (cents) => size.height - ((cents - lo) / (hi - lo)) * size.height,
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

export const gridlines = (s: Scale): { cents: number; y: number }[] => {
  const [lo, hi] = s.domain;
  const first = Math.ceil(lo / s.step) * s.step;
  const out: { cents: number; y: number }[] = [];
  for (let cents = first; cents <= hi + 1e-9; cents += s.step) out.push({ cents, y: s.y(cents) });
  return out.reverse();
};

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

export const axisTicks = (top: number, count = ZERO_TICKS): number[] =>
  niceTicks(top, count).filter((cents) => cents <= top);

export const spendAxisTicks = (top: number, bottom: number, count = ZERO_TICKS): number[] => {
  const step = stepFor(top - bottom);
  const first = Math.ceil(bottom / step - 1e-9) * step;
  const ticks: number[] = [];
  for (let cents = first; cents <= top + 1e-9; cents += step) ticks.push(Math.round(cents));
  return bottom === 0 ? axisTicks(top, count) : ticks;
};
