import { formatDollars, type IsoDate, type IsoMonth, monthEnd, monthOf } from "@finances/core";

export const heroDay = (today: IsoDate, month: IsoMonth): IsoDate => {
  if (monthOf(today) > month) return monthEnd(month);
  if (monthOf(today) < month) return `${month}-01`;
  return today;
};

export const heroChip = (
  deltaCents: number,
): { arrow: "down" | "up"; amount: string; tone: "pos" | "neg" } | null =>
  deltaCents === 0
    ? null
    : {
        arrow: deltaCents < 0 ? "down" : "up",
        amount: formatDollars(Math.abs(deltaCents)),
        tone: deltaCents < 0 ? "pos" : "neg",
      };

const MIN_TINT = 14;

export const tintFor = (index: number, count: number): number =>
  count <= 1 ? 100 : Math.round(100 - (index * (100 - MIN_TINT)) / (count - 1));

const PROJECTION_MIN_DAYS = 7;

export const projectedVisible = (day: IsoDate): boolean =>
  Number(day.slice(8, 10)) >= PROJECTION_MIN_DAYS;
