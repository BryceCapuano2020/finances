import type { IsoDate, IsoMonth } from "./domain.ts";

const DAY_MS = 86_400_000;

const ISO_DAY = /^(\d{4})-(\d{2})-(\d{2})/;
const MONTH_DAYS = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
const FAST_YEARS = { from: 1000, to: 9999 };

const isLeapYear = (year: number) => (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;

const parseMs = (date: IsoDate): number => Date.parse(`${date.slice(0, 10)}T00:00:00Z`);
const formatMs = (ms: number): IsoDate =>
  Number.isNaN(ms) ? "" : new Date(ms).toISOString().slice(0, 10);

const toMs = (date: IsoDate): number => {
  const parts = ISO_DAY.exec(date);
  if (!parts) return parseMs(date);
  const [year, month, day] = [Number(parts[1]), Number(parts[2]), Number(parts[3])];
  const last = month === 2 && isLeapYear(year) ? 29 : (MONTH_DAYS[month - 1] ?? 0);
  return year >= FAST_YEARS.from && day >= 1 && day <= last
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
