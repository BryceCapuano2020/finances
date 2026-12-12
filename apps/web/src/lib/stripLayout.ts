import type { IsoDate, IsoMonth, StripDay } from "@finances/core";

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
  columnDates: IsoDate[];
}

const mondayRow = (date: IsoDate): number =>
  (new Date(`${date}T00:00:00Z`).getUTCDay() + 6) % DAYS_IN_WEEK;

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
  const columnDates = cells.filter((c, i) => i === 0 || c.row === 0).map((c) => c.day.date);
  return { cells, columns: (cells.at(-1)?.col ?? -1) + 1, monthStarts, columnDates };
};
