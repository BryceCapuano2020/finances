import { type IsoDate, type Period, periodContains, periodOf } from "@finances/core";
import { longDay, monthName, shortDate } from "./dates.ts";

export const PERIOD_KINDS = ["day", "week", "month", "year"] as const;

export const periodLabel = (period: Period): string => {
  if (period.kind === "day") return longDay(period.start);
  if (period.kind === "week") return `${shortDate(period.start)} to ${shortDate(period.end)}`;
  if (period.kind === "month") return monthName(period.start.slice(0, 7));
  return period.start.slice(0, 4);
};

export const withKind = (period: Period, kind: Period["kind"], today: IsoDate): Period =>
  periodOf(kind, periodContains(period, today) ? today : period.start);

export const budgetMonth = (period: Period): string => period.start.slice(0, 7);

export const periodThrough = (period: Period, today: IsoDate): IsoDate => {
  if (today < period.start) return period.start;
  return today > period.end ? period.end : today;
};
