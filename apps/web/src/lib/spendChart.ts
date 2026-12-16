import type { PaceAxis } from "@finances/core";

interface Point {
  x: number;
  y: number;
}

export interface SpendChart {
  line: Point[];
  referenceLine: Point[];
  projection: Point[] | null;
  end: Point;
  top: number;
  bottom: number;
  zero: number;
  ticks: { cents: number; y: number }[];
  planY: number | null;
}

const HEADROOM = 1.12;

export const spendChart = ({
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
}): SpendChart => {
  const top = axis.topCents;
  const length = Math.max(reference.length, current.length, 2);
  const values = [...current, ...reference, ...(projected ?? [])];
  const bottom = Math.min(0, Math.min(...values) * HEADROOM);
  const at = (i: number, cents: number): Point => ({
    x: i / (length - 1),
    y: (top - cents) / (top - bottom),
  });
  const line = current.map((c, i) => at(i, c));
  const referenceLine = reference.map((c, i) => at(i, c));
  const end = line.at(-1) ?? at(0, 0);
  const first = current.length - 1;
  const projection = projected?.map((c, i) => at(first + i, c)) ?? null;
  const y = (cents: number): number => at(0, cents).y;
  return {
    ticks: axis.ticks.map((cents) => ({ cents, y: y(cents) })),
    planY: planCents === null ? null : y(planCents),
    line,
    referenceLine,
    projection,
    end,
    top,
    bottom,
    zero: top / (top - bottom),
  };
};
