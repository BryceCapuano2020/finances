import { addDays, daysBetween, type IsoDate, type Period } from "@finances/core";
import { longDay, monthLabel, shortDate } from "./dates.ts";

const WEEK = 7;

export const hoverIndex = (fraction: number, length: number, first = 1): number =>
  Math.min(length - 1, Math.max(first, Math.round(fraction * (length - 1))));

export const keyStep = (key: string, index: number, max: number, min = 1): number | null => {
  const jumps: Record<string, number> = {
    ArrowLeft: index - 1,
    ArrowDown: index - 1,
    ArrowRight: index + 1,
    ArrowUp: index + 1,
    PageUp: index + WEEK,
    PageDown: index - WEEK,
    Home: min,
    End: max,
  };
  const next = jumps[key];
  return next === undefined ? null : Math.min(max, Math.max(min, next));
};

export const firstDataIndex = (period: Period, historyFrom?: IsoDate): number => {
  if (!historyFrom || historyFrom <= period.start) return 1;
  if (period.kind === "year") {
    return historyFrom.slice(0, 4) === period.start.slice(0, 4)
      ? Number(historyFrom.slice(5, 7))
      : 1;
  }
  return daysBetween(period.start, historyFrom) + 1;
};

export const hoverLabel = (period: Period, index: number, today: IsoDate): string =>
  period.kind === "year"
    ? monthLabel(`${period.start.slice(0, 4)}-${String(index).padStart(2, "0")}`)
    : longDay(addDays(period.start as IsoDate, index - 1), today);

export const tickLabel = (period: Period, index: number): string =>
  period.kind === "year"
    ? monthLabel(`${period.start.slice(0, 4)}-${String(index).padStart(2, "0")}`).slice(0, 3)
    : shortDate(addDays(period.start as IsoDate, index - 1));

export const indexTicks = (last: number, count: number): number[] => {
  if (last <= 1 || count < 2) return [1];
  let step = 1;
  while (Math.floor((last - 1) / step) + 1 > count) step += 1;
  return Array.from({ length: Math.floor((last - 1) / step) + 1 }, (_, i) => 1 + i * step);
};
