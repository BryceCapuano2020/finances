import type { IsoDate, IsoMonth } from "./domain.ts";

const DAY_MS = 86_400_000;

const ZERO = 48;
const MONTH_DAYS = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
const FAST_YEARS = { from: 1000, to: 9999 };

const isLeapYear = (year: number) => (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;

export const monthLength = (year: number, month: number): number =>
  month === 2 && isLeapYear(year) ? 29 : (MONTH_DAYS[month - 1] ?? 0);

const parseMs = (date: IsoDate): number => Date.parse(`${date.slice(0, 10)}T00:00:00Z`);
const formatMs = (ms: number): IsoDate =>
  Number.isNaN(ms) ? "" : new Date(ms).toISOString().slice(0, 10);

const digits = (text: string, from: number, to: number): number => {
  let value = 0;
  for (let i = from; i < to; i++) {
    const digit = text.charCodeAt(i) - ZERO;
    if (!(digit >= 0 && digit <= 9)) return Number.NaN;
    value = value * 10 + digit;
  }
  return value;
};

const toMs = (date: IsoDate): number => {
  const year = digits(date, 0, 4);
  const month = digits(date, 5, 7);
  const day = digits(date, 8, 10);
  const dashed = date[4] === "-" && date[7] === "-";
  return dashed && year >= FAST_YEARS.from && day >= 1 && day <= monthLength(year, month)
    ? Date.UTC(year, month - 1, day)
    : parseMs(date);
};

const twoDigits = (n: number) => (n < 10 ? `0${n}` : String(n));

const fromMs = (ms: number): IsoDate => {
  const at = new Date(ms);
  const year = at.getUTCFullYear();
  if (!(year >= FAST_YEARS.from && year <= FAST_YEARS.to)) return formatMs(ms);
  return `${year}-${twoDigits(at.getUTCMonth() + 1)}-${twoDigits(at.getUTCDate())}`;
};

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

// Whole days since 1970-01-01. Cheap to step through, unlike repeated addDays calls.
export const dayNumber = (date: IsoDate): number => Math.round(toMs(date) / DAY_MS);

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

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

export const shortDay = (date: IsoDate, today: IsoDate): string => {
  const day = `${MONTHS[Number(date.slice(5, 7)) - 1]} ${Number(date.slice(8, 10))}`;
  return date.slice(0, 4) === today.slice(0, 4) ? day : `${day}, ${date.slice(0, 4)}`;
};

const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

export const longDay = (date: IsoDate, today: IsoDate): string =>
  `${WEEKDAYS[new Date(`${date}T00:00:00Z`).getUTCDay()]}, ${shortDay(date, today)}`;
