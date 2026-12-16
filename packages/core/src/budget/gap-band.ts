import { niceTicks } from "../money.ts";
import type { ChartPoint } from "../period/pace-axis.ts";

const MIN_GAP_CENTS = 2500;
const MIN_GAP_RATIO = 0.15;

export const isMeaningfulGap = (gapCents: number, usualCents: number): boolean =>
  Math.abs(gapCents) > Math.max(MIN_GAP_CENTS, MIN_GAP_RATIO * usualCents);

export const gapSeries = (
  current: number[],
  reference: number[],
  projects: boolean,
): { line: number[]; projection: number[] | null } => {
  const line = current.map((cents, i) => cents - (reference[i] ?? 0));
  const ahead = Math.max(reference.length, current.length) - current.length + 1;
  return { line, projection: projects ? Array(ahead).fill(line.at(-1) ?? 0) : null };
};

export interface GapChart {
  line: ChartPoint[];
  projection: ChartPoint[] | null;
  ticks: { cents: number; y: number }[];
  end: ChartPoint;
}

const GAP_HEADROOM = 1.25;
const GAP_TICKS = 3;
const GAP_MIN = 500;

export const gapChart = (line: number[], projection: number[] | null, length: number): GapChart => {
  const peak = Math.max(GAP_MIN, ...line.map(Math.abs), ...(projection ?? []).map(Math.abs));
  const step = niceTicks(peak * GAP_HEADROOM, GAP_TICKS)[1] ?? peak;
  const half = Math.ceil((peak * GAP_HEADROOM) / (2 * step)) * 2 * step;
  const at = (i: number, cents: number): ChartPoint => ({
    x: i / Math.max(1, length - 1),
    y: 0.5 - cents / (2 * half),
  });
  const points = line.map((c, i) => at(i, c));
  const cents = [-half, -half / 2, 0, half / 2, half];
  return {
    line: points,
    projection: projection?.map((c, i) => at(line.length - 1 + i, c)) ?? null,
    ticks: cents.map((c) => ({ cents: c, y: at(0, c).y })),
    end: points.at(-1) ?? at(0, 0),
  };
};
