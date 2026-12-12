import { formatDollars, type IsoMonth, type SpendingPace } from "@finances/core";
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

export const paceHeadline = (
  deltaCents: number | null,
): { text: string; tone: "pos" | "neg" | "muted" } => {
  if (deltaCents === null)
    return { text: "Not enough history for a usual pace yet", tone: "muted" };
  if (deltaCents === 0) return { text: "On your usual pace", tone: "muted" };
  return deltaCents < 0
    ? { text: `${formatDollars(-deltaCents)} under your usual pace`, tone: "pos" }
    : { text: `${formatDollars(deltaCents)} over your usual pace`, tone: "neg" };
};
