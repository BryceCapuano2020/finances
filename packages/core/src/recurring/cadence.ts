import { addDays, addMonths, daysBetween, monthEnd, monthOf } from "../dates.ts";
import type { Cadence, IsoDate } from "../domain.ts";
import { median } from "../insights/format.ts";

export type DetectedCadence = "weekly" | "biweekly" | "monthly" | "annual";

const PERIOD_DAYS: Record<DetectedCadence, number> = {
  weekly: 7,
  biweekly: 14,
  monthly: 30,
  annual: 365,
};

const INTERVAL_TOLERANCE = 0.2;

const withinPeriod = (days: number, cadence: DetectedCadence): boolean =>
  Math.abs(days - PERIOD_DAYS[cadence]) <= PERIOD_DAYS[cadence] * INTERVAL_TOLERANCE;

export const cadenceOf = (dates: IsoDate[]): DetectedCadence | null => {
  const intervals = dates.slice(1).map((date, i) => daysBetween(dates[i] ?? date, date));
  const typical = median(intervals);
  const cadence = (Object.keys(PERIOD_DAYS) as DetectedCadence[]).find((c) =>
    withinPeriod(typical, c),
  );
  return cadence && intervals.every((days) => withinPeriod(days, cadence)) ? cadence : null;
};

const addCalendarMonths = (date: IsoDate, months: number): IsoDate => {
  const month = addMonths(monthOf(date), months);
  const lastDay = Number(monthEnd(month).slice(8));
  return `${month}-${String(Math.min(Number(date.slice(8)), lastDay)).padStart(2, "0")}`;
};

const STEPS: Record<Cadence, { days?: number; months?: number }> = {
  weekly: { days: 7 },
  biweekly: { days: 14 },
  semimonthly: { days: 15 },
  monthly: { months: 1 },
  quarterly: { months: 3 },
  annual: { months: 12 },
};

export const nextOccurrence = (date: IsoDate, cadence: Cadence): IsoDate => {
  const step = STEPS[cadence];
  return step.days ? addDays(date, step.days) : addCalendarMonths(date, step.months ?? 1);
};

export const periodStart = (today: IsoDate, cadence: DetectedCadence): IsoDate => {
  if (cadence === "weekly") return addDays(today, -6);
  if (cadence === "biweekly") return addDays(today, -13);
  return cadence === "monthly" ? `${monthOf(today)}-01` : `${today.slice(0, 4)}-01-01`;
};
