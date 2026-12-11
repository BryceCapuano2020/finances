import type { IsoDate, IsoMonth } from "../domain.ts";

const DAY_MS = 86_400_000;
const MONTH_NAMES = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];

const toMs = (date: IsoDate): number => Date.parse(`${date}T00:00:00Z`);

export const monthOf = (date: IsoDate): IsoMonth => date.slice(0, 7);

export const addDays = (date: IsoDate, days: number): IsoDate =>
  new Date(toMs(date) + days * DAY_MS).toISOString().slice(0, 10);

export const daysBetween = (from: IsoDate, to: IsoDate): number =>
  Math.round((toMs(to) - toMs(from)) / DAY_MS);

export const addMonths = (month: IsoMonth, count: number): IsoMonth => {
  const year = Number(month.slice(0, 4));
  const index = Number(month.slice(5, 7)) - 1 + count;
  const shiftedYear = year + Math.floor(index / 12);
  const shiftedMonth = ((index % 12) + 12) % 12;
  return `${shiftedYear}-${String(shiftedMonth + 1).padStart(2, "0")}`;
};

export const monthLabel = (month: IsoMonth): string =>
  `${MONTH_NAMES[Number(month.slice(5, 7)) - 1]} ${month.slice(0, 4)}`;
