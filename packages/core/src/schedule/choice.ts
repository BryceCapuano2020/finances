import { addDays, monthEnd, monthOf } from "../dates.ts";
import type { Cents, IsoDate } from "../domain.ts";
import type { Cadence, MonthDay, ScheduleEntry } from "./types.ts";

const WEEKS = { Weekly: 1, "Every 2 weeks": 2, "Every 4 weeks": 4 } as const;

const MONTHS = {
  Monthly: 1,
  "Every 2 months": 2,
  Quarterly: 3,
  "Every 6 months": 6,
  Yearly: 12,
} as const;

export const cadenceChoices = [
  "Weekly",
  "Every 2 weeks",
  "Twice a month",
  "Every 4 weeks",
  "Monthly",
  "Every 2 months",
  "Quarterly",
  "Every 6 months",
  "Yearly",
] as const;

export type CadenceChoice = (typeof cadenceChoices)[number];

const choiceFor = (table: Record<string, number>, interval: number) =>
  Object.keys(table).find((name) => table[name] === interval) as CadenceChoice;

export const choiceOf = (cadence: Cadence): CadenceChoice | null => {
  if (cadence.every === "unknown") return null;
  if (cadence.every === "half-month") return "Twice a month";
  return choiceFor(cadence.every === "week" ? WEEKS : MONTHS, cadence.interval);
};

export const cadenceName = (cadence: Cadence): string | null =>
  cadence.every === "month" && cadence.interval === 1 && cadence.day === "last"
    ? "Last day of the month"
    : choiceOf(cadence);

const isLastDay = (date: IsoDate) => date === monthEnd(monthOf(date));

const fallsOn = (day: MonthDay, date: IsoDate) => {
  const shown = Number(date.slice(8));
  if (!isLastDay(date)) return day === shown;
  return day === "last" || day >= shown;
};

const monthDays = (cadence: Cadence | undefined): MonthDay[] => {
  if (cadence?.every === "month") return [cadence.day];
  return cadence?.every === "half-month" ? cadence.days : [];
};

export const secondDayOf = (cadence: Cadence, next: IsoDate): MonthDay => {
  if (cadence.every !== "half-month") return "last";
  const [first, second] = cadence.days;
  if (Number(next.slice(8)) === first) return second;
  if (Number(next.slice(8)) === second) return first;
  return fallsOn(first, next) ? second : first;
};

export const cadenceFrom = (
  choice: CadenceChoice,
  next: IsoDate,
  secondDay: MonthDay,
  previous?: Cadence,
): Cadence => {
  if (choice in WEEKS) return { every: "week", interval: WEEKS[choice as keyof typeof WEEKS] };
  const exact = Number(next.slice(8));
  const kept = monthDays(previous).filter((d) => d !== secondDay && fallsOn(d, next));
  const day: MonthDay = kept.includes(exact) ? exact : (kept[0] ?? exact);
  if (choice !== "Twice a month")
    return { every: "month", interval: MONTHS[choice as keyof typeof MONTHS], day };
  const clashes = secondDay === day || (secondDay === "last" && isLastDay(next));
  const apart: MonthDay = Number(addDays(next, 14).slice(8)) === 1 ? "last" : 1;
  return { every: "half-month", days: [day, clashes ? apart : secondDay] };
};

export const signedFor = (kind: ScheduleEntry["kind"], size: Cents): Cents =>
  kind === "paycheck" ? size : -size;
