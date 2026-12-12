import type { IsoMonth, SpendingPace } from "@finances/core";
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
