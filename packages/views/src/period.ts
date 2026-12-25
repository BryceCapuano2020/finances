import {
  addDays,
  type IsoDate,
  type IsoMonth,
  monthOf,
  type Period,
  periodContains,
  periodOf,
} from "@finances/core";
import { fullDate, monthName, shortDate } from "./dates.ts";

export const PERIOD_KINDS = ["day", "week", "month", "year"] as const;

const WEEK_MIDDLE = 3;

const year = (iso: IsoDate): string => iso.slice(0, 4);

export const periodLabel = (period: Period): string => {
  if (period.kind === "day") return fullDate(period.start);
  if (period.kind === "week") {
    const from = year(period.start) === year(period.end) ? "" : `, ${year(period.start)}`;
    return `${shortDate(period.start)}${from} to ${shortDate(period.end)}, ${year(period.end)}`;
  }
  if (period.kind === "month")
    return `${monthName(period.start.slice(0, 7))} ${year(period.start)}`;
  return year(period.start);
};

export const withKind = (period: Period, kind: Period["kind"], today: IsoDate): Period =>
  periodOf(kind, periodContains(period, today) ? today : period.start);

export const budgetMonth = (period: Period): string =>
  monthOf(period.kind === "week" ? addDays(period.start, WEEK_MIDDLE) : period.start);

export const linkMonth = (period: Period, today: IsoDate): IsoMonth | null => {
  const month = budgetMonth(period);
  return month < monthOf(today) ? month : null;
};

export const monthOnly = (period: Period, today: IsoDate): Period => {
  if (period.kind === "month") return period;
  if (period.kind !== "year") return periodOf("month", `${budgetMonth(period)}-01`);
  if (periodContains(period, today)) return periodOf("month", today);
  return periodOf("month", period.end < today ? period.end : period.start);
};

export { periodThrough } from "@finances/core";
