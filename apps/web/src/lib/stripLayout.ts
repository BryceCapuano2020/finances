import type { IsoMonth, Period, PeriodLimits, StripDay } from "@finances/core";
import { mondayRow } from "./dates.ts";

const DAYS_IN_WEEK = 7;

interface StripCell {
  col: number;
  row: number;
  day: StripDay;
}

export interface StripLayout {
  cells: StripCell[];
  columns: number;
  monthStarts: { month: IsoMonth; col: number }[];
}

export const stripLayout = (days: StripDay[]): StripLayout => {
  const first = days[0];
  const offset = first ? mondayRow(first.date) : 0;
  const cells = days.map((day, i) => ({
    col: Math.floor((i + offset) / DAYS_IN_WEEK),
    row: (i + offset) % DAYS_IN_WEEK,
    day,
  }));
  const monthStarts = cells
    .filter((c) => c.day.date.endsWith("-01"))
    .map((c) => ({ month: c.day.date.slice(0, 7), col: c.col }));
  return { cells, columns: (cells.at(-1)?.col ?? -1) + 1, monthStarts };
};

export const stripYear = (period: Period, shown: number): number => {
  const first = Number(period.start.slice(0, 4));
  const last = Number(period.end.slice(0, 4));
  return shown >= first && shown <= last ? shown : first;
};

export const stripDisabled = (date: string, limits: PeriodLimits): boolean =>
  date < limits.first || date > limits.last;
