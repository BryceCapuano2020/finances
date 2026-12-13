interface Point {
  x: number;
  y: number;
}

export interface SpendChart {
  line: Point[];
  referenceLine: Point[];
  projection: Point[] | null;
  shadeTone: "pos" | "neg" | null;
  end: Point;
  top: number;
  bottom: number;
  zero: number;
}

const HEADROOM = 1.12;
const MIN_TOP = 1000;

export const spendChart = ({
  current,
  reference,
  projection: projected,
}: {
  current: number[];
  reference: number[];
  projection: number[] | null;
}): SpendChart => {
  const length = Math.max(reference.length, current.length, 2);
  const values = [...current, ...reference, ...(projected ?? [])];
  const top = Math.max(MIN_TOP, Math.max(...values) * HEADROOM);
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
  const last = current.length - 1;
  const gap = reference.length > last ? (current[last] ?? 0) - (reference[last] ?? 0) : null;
  const shadeTone = gap === null || reference.length === 0 ? null : gap > 0 ? "neg" : "pos";
  return {
    line,
    referenceLine,
    projection,
    shadeTone,
    end,
    top,
    bottom,
    zero: top / (top - bottom),
  };
};
