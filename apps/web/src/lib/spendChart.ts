export interface Point {
  x: number;
  y: number;
}

export interface SpendChart {
  line: Point[];
  referenceLine: Point[];
  projection: [Point, Point] | null;
  shadeTone: "pos" | "neg" | null;
  end: Point;
}

const HEADROOM = 1.12;

export const spendChart = ({
  current,
  reference,
  projectedCents,
}: {
  current: number[];
  reference: number[];
  projectedCents: number | null;
}): SpendChart => {
  const length = Math.max(reference.length, current.length, 2);
  const top = Math.max(1, ...current, ...reference, projectedCents ?? 0) * HEADROOM;
  const at = (i: number, cents: number): Point => ({ x: i / (length - 1), y: 1 - cents / top });
  const line = current.map((c, i) => at(i, c));
  const referenceLine = reference.map((c, i) => at(i, c));
  const end = line.at(-1) ?? at(0, 0);
  const projection: [Point, Point] | null =
    projectedCents === null ? null : [end, at(length - 1, projectedCents)];
  const last = current.length - 1;
  const gap = reference.length > last ? (current[last] ?? 0) - (reference[last] ?? 0) : null;
  const shadeTone = gap === null || reference.length === 0 ? null : gap > 0 ? "neg" : "pos";
  return { line, referenceLine, projection, shadeTone, end };
};
