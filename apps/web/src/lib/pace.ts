import { formatSigned, type IsoMonth, type SpendingPace } from "@finances/core";
import type { SeriesPoint } from "./networth.ts";

const dated = (curve: number[], month: IsoMonth): SeriesPoint[] =>
  curve.map((cents, i) => ({ date: `${month}-${String(Math.max(i, 1)).padStart(2, "0")}`, cents }));

export const paceSeries = (
  pace: SpendingPace,
  month: IsoMonth,
): { current: SeriesPoint[]; average: SeriesPoint[] } => ({
  current: dated(pace.current, month),
  average: dated(pace.average, month),
});

export const paceFigures = (
  pace: SpendingPace,
): { spentCents: number; delta: { text: string; tone: "pos" | "caution" } | null } => {
  const spentCents = pace.current.at(-1) ?? 0;
  const gap = pace.deltaCents;
  if (gap === null || gap === 0) return { spentCents, delta: null };
  return { spentCents, delta: { text: formatSigned(gap), tone: gap < 0 ? "pos" : "caution" } };
};
