import { niceTicks } from "./money.ts";

const PAD_SHARE = 0.15;
const FLAT_SHARE = 0.01;
const ZERO_TICKS = 3;
const COUNT_UP_POWER = 3;

export const peakCents = (values: number[]): number => Math.max(1, ...values);

export const fraction = (cents: number, peak: number): number => (peak === 0 ? 0 : cents / peak);

export const countUpCents = (cents: number, t: number): number =>
  Math.round(cents * (1 - (1 - Math.max(0, t)) ** COUNT_UP_POWER));

export interface ValueAxis {
  lo: number;
  hi: number;
  step: number;
  ticks: number[];
  position: (cents: number) => number;
}

const stepFor = (span: number, count = ZERO_TICKS): number => niceTicks(span, count)[1] ?? span;

const zeroDomain = (values: number[], count?: number): [number, number, number] => {
  const min = Math.min(0, ...values);
  const max = Math.max(1, ...values);
  const step = stepFor(max - min, count);
  return [Math.floor(min / step) * step, Math.ceil(max / step) * step, step];
};

const paddedDomain = (values: number[]): [number, number, number] => {
  if (values.length === 0) return [0, 1, stepFor(1)];
  const min = Math.min(...values);
  const max = Math.max(...values);
  const pad = max === min ? Math.max(Math.abs(max) * FLAT_SHARE, 1) : (max - min) * PAD_SHARE;
  const [lo, hi] = [min - pad, max + pad];
  return [lo, hi, stepFor(hi - lo)];
};

const ticksIn = (lo: number, hi: number, step: number): number[] => {
  const out: number[] = [];
  for (let cents = Math.ceil(lo / step) * step; cents <= hi + 1e-9; cents += step) out.push(cents);
  return out;
};

export const valueAxis = (
  values: number[],
  options: { zero?: boolean; count?: number } = {},
): ValueAxis => {
  const [lo, hi, step] = options.zero ? zeroDomain(values, options.count) : paddedDomain(values);
  return {
    lo,
    hi,
    step,
    ticks: ticksIn(lo, hi, step),
    position: (cents) => (cents - lo) / (hi - lo),
  };
};

export interface MonthBarFigures {
  avg: number;
  plan: number;
  bars: number[];
  outlines: number[];
  over: boolean[];
}

export const monthBarFigures = (input: {
  cents: number[];
  avgCents: number | null;
  projectedCents?: number | undefined;
  planCents?: number | undefined;
}): MonthBarFigures => {
  const { cents, avgCents, projectedCents = 0, planCents = 0 } = input;
  const peak = peakCents([avgCents ?? 0, projectedCents, planCents, ...cents]);
  const inPlot = (value: number) => fraction(Math.max(0, value), peak);
  return {
    avg: inPlot(avgCents ?? 0),
    plan: inPlot(planCents),
    bars: cents.map(inPlot),
    outlines: cents.map((c) => inPlot(Math.max(projectedCents, c))),
    over: cents.map((c) => avgCents !== null && c > avgCents),
  };
};
