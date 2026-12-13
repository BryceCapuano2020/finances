import {
  addDays,
  type CompareTo,
  comparePeriod,
  formatDollars,
  type IsoDate,
  type IsoMonth,
  includedFlexible,
  isMeaningfulGap,
  niceTicks,
  type PaceComparison,
  type Period,
  type Snapshot,
  upcomingBillCents,
  withoutBills,
} from "@finances/core";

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
  const flexible = comparePeriod(includedFlexible(snapshot), period, today, to, historyFrom);
  if (chart !== "band") return { cmp: flexible, bills: null, flexibleCents: flexible.spentCents };
  const cmp = comparePeriod(snapshot, period, today, to, historyFrom);
  const rest = comparePeriod(withoutBills(snapshot), period, today, to, historyFrom);
  const bills = cmp.current.map((cents, i) => cents - (rest.current[i] ?? 0));
  bills.forEach((cents, i) => {
    bills[i] = Math.max(cents, bills[i - 1] ?? 0);
  });
  if (period.kind === "month") {
    const due = upcomingBillCents(snapshot, period.start.slice(0, 7), today);
    const days = cmp.reference.length - 1;
    for (let i = bills.length; i <= days; i += 1) {
      bills.push((bills[i - 1] ?? 0) + (due.get(addDays(period.start, i - 1)) ?? 0));
    }
  }
  return { cmp, bills, flexibleCents: flexible.spentCents };
};

export const landedAt = (curve: number[], endCents: number): number[] => {
  const steps = Math.max(1, curve.length - 1);
  const off = endCents - (curve.at(-1) ?? 0);
  return curve.map((cents, i) => cents + Math.round((off * i) / steps));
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
): { arrow: "down" | "up"; amount: string; tone: "pos" | "neutral" } | null =>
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
              : "neutral",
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

const GAP_HEADROOM = 1.25;
const GAP_TICKS = 3;
const GAP_MIN = 500;

export const gapChart = (line: number[], projection: number[] | null, length: number): GapChart => {
  const peak = Math.max(GAP_MIN, ...line.map(Math.abs), ...(projection ?? []).map(Math.abs));
  const step = niceTicks(peak * GAP_HEADROOM, GAP_TICKS)[1] ?? peak;
  const half = Math.ceil((peak * GAP_HEADROOM) / (2 * step)) * 2 * step;
  const at = (i: number, cents: number): Pt => ({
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

export const calendarMonthOf = (period: Period, today: IsoDate): IsoMonth => {
  if (period.kind !== "year") return period.start.slice(0, 7);
  if (today >= period.start && today <= period.end) return today.slice(0, 7);
  return today > period.end ? period.end.slice(0, 7) : period.start.slice(0, 7);
};
