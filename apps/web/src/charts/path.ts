export interface Pt {
  x: number;
  y: number;
}

const vertex = (p: Pt, i: number): string => `${i ? "L" : "M"}${p.x.toFixed(2)} ${p.y.toFixed(2)}`;

export const pointsPath = (points: Pt[]): string => points.map(vertex).join(" ");

export const areaPath = (points: Pt[], bottom: number): string => {
  const first = points[0];
  const last = points.at(-1);
  if (!first || !last) return "";
  return `${pointsPath(points)} L${last.x.toFixed(2)} ${bottom} L${first.x.toFixed(2)} ${bottom}Z`;
};

export const bandPath = (upper: Pt[], lower: Pt[]): string =>
  `${pointsPath(upper)} L${[...lower]
    .reverse()
    .map((p) => `${p.x.toFixed(2)} ${p.y.toFixed(2)}`)
    .join(" L")}Z`;
