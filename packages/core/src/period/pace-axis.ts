import { niceTicks } from "../money.ts";

const HEADROOM = 1.12;
const MIN_TOP_CENTS = 10_000;
const TICK_COUNT = 4;

export interface PaceAxis {
  ticks: number[];
  topCents: number;
}

/**
 * The y axis of the pace chart. It starts at $0, grows to fit the highest line and the Plan, and
 * ends on a tick, so the top tick is never below any value drawn.
 */
export const paceAxis = (values: number[], planCents: number | null): PaceAxis => {
  const peak = Math.max(0, ...values, planCents ?? 0);
  const ticks = niceTicks(Math.max(MIN_TOP_CENTS, peak * HEADROOM), TICK_COUNT);
  return { ticks, topCents: ticks.at(-1) ?? MIN_TOP_CENTS };
};

export interface ChartPoint {
  x: number;
  y: number;
}

export interface PaceChart {
  line: ChartPoint[];
  referenceLine: ChartPoint[];
  projection: ChartPoint[] | null;
  end: ChartPoint;
  top: number;
  bottom: number;
  zero: number;
  ticks: { cents: number; y: number }[];
  planY: number | null;
}

const FLOOR_ROOM = 1.12;

export const paceChart = ({
  current,
  reference,
  projection: projected,
  axis,
  planCents,
}: {
  current: number[];
  reference: number[];
  projection: number[] | null;
  axis: PaceAxis;
  planCents: number | null;
}): PaceChart => {
  const top = axis.topCents;
  const length = Math.max(reference.length, current.length, 2);
  const values = [...current, ...reference, ...(projected ?? [])];
  const bottom = Math.min(0, Math.min(...values) * FLOOR_ROOM);
  const at = (i: number, cents: number): ChartPoint => ({
    x: i / (length - 1),
    y: (top - cents) / (top - bottom),
  });
  const line = current.map((c, i) => at(i, c));
  const first = current.length - 1;
  const y = (cents: number): number => at(0, cents).y;
  return {
    ticks: axis.ticks.map((cents) => ({ cents, y: y(cents) })),
    planY: planCents === null ? null : y(planCents),
    line,
    referenceLine: reference.map((c, i) => at(i, c)),
    projection: projected?.map((c, i) => at(first + i, c)) ?? null,
    end: line.at(-1) ?? at(0, 0),
    top,
    bottom,
    zero: top / (top - bottom),
  };
};
