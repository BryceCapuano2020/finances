import type { IsoDate, IsoMonth } from "./domain.ts";

const DAY_MS = 86_400_000;

const toMs = (date: IsoDate): number => Date.parse(`${date.slice(0, 10)}T00:00:00Z`);
const fromMs = (ms: number): IsoDate =>
  Number.isNaN(ms) ? "" : new Date(ms).toISOString().slice(0, 10);

const ISO_MONTH = /^\d{4}-(0[1-9]|1[0-2])$/;

export const isIsoMonth = (value: string): value is IsoMonth => ISO_MONTH.test(value);

export const todayIso = (now: Date = new Date(), timeZone = "UTC"): IsoDate =>
  new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);

export const monthOf = (date: IsoDate): IsoMonth => date.slice(0, 7);

export const addDays = (date: IsoDate, days: number): IsoDate => fromMs(toMs(date) + days * DAY_MS);

export const daysBetween = (from: IsoDate, to: IsoDate): number =>
  Math.round((toMs(to) - toMs(from)) / DAY_MS);

export const addMonths = (month: IsoMonth, count: number): IsoMonth => {
  const index = Number(month.slice(0, 4)) * 12 + Number(month.slice(5, 7)) - 1 + count;
  return `${Math.floor(index / 12)}-${String((index % 12) + 1).padStart(2, "0")}`;
};

export const monthEnd = (month: IsoMonth): IsoDate => addDays(`${addMonths(month, 1)}-01`, -1);

export const isRangeInOrder = (from: IsoDate | undefined, to: IsoDate | undefined): boolean =>
  !from || !to || from <= to;
