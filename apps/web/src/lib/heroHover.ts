import { addDays, type IsoDate, type Period } from "@finances/core";
import { longDay, monthLabel } from "./dates.ts";

export const hoverIndex = (fraction: number, length: number, last: number): number =>
  Math.min(last, Math.max(1, Math.round(fraction * (length - 1))));

export const stepIndex = (index: number | null, step: number, last: number): number =>
  Math.min(last, Math.max(1, (index ?? last) + step));

export const hoverLabel = (period: Period, index: number): string =>
  period.kind === "year"
    ? monthLabel(`${period.start.slice(0, 4)}-${String(index).padStart(2, "0")}`)
    : longDay(addDays(period.start as IsoDate, index - 1));
