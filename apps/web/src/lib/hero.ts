import {
  type CompareTo,
  comparePeriod,
  formatDollars,
  type IsoDate,
  isMeaningfulGap,
  type PaceComparison,
  type Period,
  type Snapshot,
  withoutBills,
} from "@finances/core";
import { axisTicks } from "./chartScale.ts";

export type SpendingChart = NonNullable<Snapshot["viewSettings"]>["spendingChart"];

export const DEFAULT_CHART: SpendingChart = "flexible";

export interface SpendingView {
  cmp: PaceComparison;
  bills: number[] | null;
  flexibleCents: number;
}

export const spendingView = (
  snapshot: Snapshot,
  period: Period,
  today: IsoDate,
  to: CompareTo,
  historyFrom: IsoDate | undefined,
  chart: SpendingChart,
): SpendingView => {
  const flexible = comparePeriod(withoutBills(snapshot), period, today, to, historyFrom);
  if (chart !== "band") return { cmp: flexible, bills: null, flexibleCents: flexible.spentCents };
  const cmp = comparePeriod(snapshot, period, today, to, historyFrom);
  const bills = cmp.current.map((cents, i) => cents - (flexible.current[i] ?? 0));
  return { cmp, bills, flexibleCents: flexible.spentCents };
};

export const gapSeries = (
  current: number[],
  reference: number[],
  projects: boolean,
): { line: number[]; projection: number[] | null } => {
  const line = current.map((cents, i) => cents - (reference[i] ?? 0));
  const ahead = Math.max(reference.length, current.length) - current.length + 1;
  return { line, projection: projects ? Array(ahead).fill(line.at(-1) ?? 0) : null };
};

export const heroChip = (
  deltaCents: number,
  usualCents?: number,
): { arrow: "down" | "up"; amount: string; tone: "pos" | "neg" | "neutral" } | null =>
  Math.round(Math.abs(deltaCents) / 100) === 0
    ? null
    : {
        arrow: deltaCents < 0 ? "down" : "up",
        amount: formatDollars(Math.abs(deltaCents)),
        tone:
          usualCents !== undefined && !isMeaningfulGap(deltaCents, usualCents)
            ? "neutral"
            : deltaCents < 0
              ? "pos"
              : "neg",
      };

const MIN_TINT = 14;

export const tintFor = (index: number, count: number): number =>
  count <= 1 ? 100 : Math.round(100 - (index * (100 - MIN_TINT)) / (count - 1));

const PROJECTION_MIN_DAYS = 7;

export const projectedVisible = (day: IsoDate): boolean =>
  Number(day.slice(8, 10)) >= PROJECTION_MIN_DAYS;

interface Pt {
  x: number;
  y: number;
}

export interface GapChart {
  line: Pt[];
  projection: Pt[] | null;
  ticks: { cents: number; y: number }[];
  end: Pt;
}

const GAP_HEADROOM = 1.12;

export const gapChart = (line: number[], projection: number[] | null, length: number): GapChart => {
  const half =
    Math.max(1, ...line.map(Math.abs), ...(projection ?? []).map(Math.abs)) * GAP_HEADROOM;
  const at = (i: number, cents: number): Pt => ({
    x: i / Math.max(1, length - 1),
    y: 0.5 - cents / (2 * half),
  });
  const points = line.map((c, i) => at(i, c));
  const above = axisTicks(half).filter((c) => c > 0);
  const cents = [...above.map((c) => -c).reverse(), 0, ...above];
  return {
    line: points,
    projection: projection?.map((c, i) => at(line.length - 1 + i, c)) ?? null,
    ticks: cents.map((c) => ({ cents: c, y: at(0, c).y })),
    end: points.at(-1) ?? at(0, 0),
  };
};
