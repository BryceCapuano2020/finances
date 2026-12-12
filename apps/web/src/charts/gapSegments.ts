import type { Pt } from "./path.ts";

export interface GapSegment {
  tone: "pos" | "neg";
  upper: Pt[];
  lower: Pt[];
}

const toneOf = (gap: number): "pos" | "neg" => (gap > 0 ? "neg" : "pos");

export const gapSegments = (actual: Pt[], usual: Pt[]): GapSegment[] => {
  const count = Math.min(actual.length, usual.length);
  if (count < 2) return [];
  const gaps = Array.from({ length: count }, (_, i) => (usual[i]?.y ?? 0) - (actual[i]?.y ?? 0));
  const first = gaps.find((g) => g !== 0) ?? 0;
  const segments: GapSegment[] = [];
  let current: GapSegment = { tone: toneOf(first), upper: [], lower: [] };
  for (let i = 0; i < count; i++) {
    const a = actual[i];
    const u = usual[i];
    const gap = gaps[i] ?? 0;
    if (!a || !u) continue;
    const prev = gaps[i - 1] ?? 0;
    const pa = actual[i - 1];
    if (i > 0 && pa && prev * gap < 0) {
      const t = prev / (prev - gap);
      const cross = { x: pa.x + (a.x - pa.x) * t, y: pa.y + (a.y - pa.y) * t };
      current.upper.push(cross);
      current.lower.push(cross);
      segments.push(current);
      current = { tone: toneOf(gap), upper: [cross], lower: [cross] };
    }
    current.upper.push(a);
    current.lower.push(u);
  }
  segments.push(current);
  return segments;
};
