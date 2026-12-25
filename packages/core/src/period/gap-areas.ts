import type { ChartPoint } from "./pace-axis.ts";

export interface GapArea {
  under: boolean;
  points: ChartPoint[];
}

export const gapAreas = (line: ChartPoint[], reference: ChartPoint[]): GapArea[] => {
  const areas: GapArea[] = [];
  let top: ChartPoint[] = [];
  let bottom: ChartPoint[] = [];
  let under = false;
  const close = () => {
    if (top.length > 0) areas.push({ under, points: [...top, ...bottom.reverse()] });
    top = [];
    bottom = [];
  };
  const add = (a: ChartPoint, b: ChartPoint) => {
    top.push(a);
    if (a.x !== b.x || a.y !== b.y) bottom.push(b);
  };
  const length = Math.min(line.length, reference.length);
  for (let i = 1; i < length; i++) {
    const [a, b] = [line[i - 1] as ChartPoint, line[i] as ChartPoint];
    const [c, d] = [reference[i - 1] as ChartPoint, reference[i] as ChartPoint];
    const before = a.y - c.y;
    const after = b.y - d.y;
    if (before === 0 && after === 0) {
      close();
      continue;
    }
    if (top.length === 0) {
      under = (before || after) > 0;
      add(a, c);
    }
    if (before * after < 0) {
      const t = before / (before - after);
      const cross = { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t };
      add(cross, cross);
      close();
      under = after > 0;
      add(cross, cross);
    }
    add(b, d);
    if (after === 0) close();
  }
  close();
  return areas;
};
