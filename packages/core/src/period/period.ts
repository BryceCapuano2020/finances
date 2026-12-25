import { firstLoadedMonth, olderStart } from "../budget/older-range.ts";
import { addDays, addMonths, monthEnd, monthOf } from "../dates.ts";
import type { IsoDate, Snapshot } from "../domain.ts";

export type PeriodKind = "day" | "week" | "month" | "year";
export interface Period {
  kind: PeriodKind;
  start: IsoDate;
  end: IsoDate;
}

const DAYS_IN_WEEK = 7;
const PARAM = /^(day|week|month|year):(\d{4}-\d{2}-\d{2})$/;

const sinceMonday = (date: IsoDate): number =>
  (new Date(`${date}T00:00:00Z`).getUTCDay() + 6) % DAYS_IN_WEEK;

export const periodOf = (kind: PeriodKind, date: IsoDate): Period => {
  if (kind === "day") return { kind, start: date, end: date };
  if (kind === "week") {
    const start = addDays(date, -sinceMonday(date));
    return { kind, start, end: addDays(start, DAYS_IN_WEEK - 1) };
  }
  if (kind === "month") {
    const month = monthOf(date);
    return { kind, start: `${month}-01`, end: monthEnd(month) };
  }
  const year = date.slice(0, 4);
  return { kind, start: `${year}-01-01`, end: `${year}-12-31` };
};

export const shiftPeriod = (period: Period, steps: number): Period => {
  const { kind, start } = period;
  if (kind === "day") return periodOf(kind, addDays(start, steps));
  if (kind === "week") return periodOf(kind, addDays(start, steps * DAYS_IN_WEEK));
  if (kind === "month") return periodOf(kind, `${addMonths(monthOf(start), steps)}-01`);
  return periodOf(kind, `${Number(start.slice(0, 4)) + steps}-01-01`);
};

export const periodParam = (period: Period): string => `${period.kind}:${period.start}`;

export const parsePeriod = (param: string | null, today: IsoDate): Period => {
  const match = PARAM.exec(param ?? "");
  const date = match?.[2];
  if (!match || !date || Number.isNaN(Date.parse(date)) || addDays(date, 0) !== date)
    return periodOf("month", today);
  return periodOf(match[1] as PeriodKind, date);
};

export const periodContains = (period: Period, date: IsoDate): boolean =>
  date >= period.start && date <= period.end;

export interface PeriodLimits {
  first: IsoDate;
  last: IsoDate;
}

export const periodLimits = (snapshot: Snapshot, today: IsoDate): PeriodLimits => {
  const earliest = snapshot.transactions.map((t) => t.date).sort()[0] ?? today;
  return {
    first: `${monthOf(earliest)}-01`,
    last: monthEnd(addMonths(monthOf(today), 1)),
  };
};

export const historyLimits = (snapshot: Snapshot, today: IsoDate): PeriodLimits => ({
  ...periodLimits(snapshot, today),
  first: `${firstLoadedMonth(snapshot) ?? monthOf(today)}-01`,
});

const AVERAGE_REACH_MONTHS = 7;

export const needsHistory = (snapshot: Snapshot, period: Period, today: IsoDate): boolean => {
  if (!olderStart(snapshot)) return false;
  const before = snapshot.older?.before ?? "";
  const yearCardFrom = `${period.start.slice(0, 4)}-01-01`;
  if (yearCardFrom < before) return true;
  if (period.end >= today) return false;
  const reach =
    period.kind === "year"
      ? shiftPeriod(period, -1).start
      : shiftPeriod(periodOf("month", period.start), -AVERAGE_REACH_MONTHS).start;
  return reach < before;
};

export const withinLimits = (period: Period, limits: PeriodLimits): boolean =>
  period.end >= limits.first && period.start <= limits.last;

export const clampPeriod = (period: Period, limits: PeriodLimits): Period => {
  if (period.end < limits.first) return periodOf(period.kind, limits.first);
  if (period.start > limits.last) return periodOf(period.kind, limits.last);
  return period;
};

export const stepAllowed = (period: Period, steps: number, limits: PeriodLimits): boolean =>
  withinLimits(shiftPeriod(period, steps), limits);

export const periodThrough = (period: Period, today: IsoDate): IsoDate => {
  if (today < period.start) return period.start;
  return today > period.end ? period.end : today;
};
