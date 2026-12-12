import { addDays, addMonths, monthEnd, monthOf } from "../dates.ts";
import type { Cents, IsoDate, IsoMonth, Snapshot } from "../domain.ts";
import { spendingPace } from "./pace.ts";
import { completeMonthsBefore, countedIn, expenseTransactions } from "./spend.ts";

export type CompareMode = "week" | "month" | "monthLastYear" | "usual" | "year";

export interface ReferenceLabel {
  kind: "day" | "week" | "month" | "usual" | "year";
  period: string | null;
}

export interface PaceComparison {
  current: Cents[];
  reference: Cents[];
  spentCents: Cents;
  referenceToDateCents: Cents;
  referenceTotalCents: Cents;
  deltaCents: Cents;
  xLabels: "weekday" | "dayOfMonth" | "month";
  referenceLabel: ReferenceLabel;
  referenceComplete: boolean;
}

const WEEK_DAYS = 7;
const MONTHS_IN_YEAR = 12;

const dayNumber = (date: IsoDate): number => Number(date.slice(8, 10));

const monthLength = (month: IsoMonth): number => dayNumber(monthEnd(month));

const mondayOf = (date: IsoDate): IsoDate => {
  const sinceMonday = (new Date(`${date}T00:00:00Z`).getUTCDay() + 6) % WEEK_DAYS;
  return addDays(date, -sinceMonday);
};

const daysFrom = (start: IsoDate, count: number): IsoDate[] =>
  Array.from({ length: count }, (_, i) => addDays(start, i));

const monthDays = (month: IsoMonth): IsoDate[] => daysFrom(`${month}-01`, monthLength(month));

const monthsOfYear = (year: number): IsoMonth[] =>
  Array.from({ length: MONTHS_IN_YEAR }, (_, i) => `${year}-${String(i + 1).padStart(2, "0")}`);

export const curveOf = (buckets: Cents[]): Cents[] => {
  let running = 0;
  return [
    0,
    ...buckets.map((cents) => {
      running += cents;
      return running;
    }),
  ];
};

export const padTo = (curve: Cents[], length: number): Cents[] => {
  const last = curve.at(-1) ?? 0;
  return curve.length >= length ? curve : [...curve, ...Array(length - curve.length).fill(last)];
};

export const spendLookup = (snapshot: Snapshot, months: IsoMonth[]): ((date: IsoDate) => Cents) => {
  const expenses = expenseTransactions(snapshot);
  const byDate = new Map<IsoDate, Cents>();
  for (const month of new Set(months)) {
    for (const t of countedIn(snapshot, expenses, month)) {
      byDate.set(t.date, (byDate.get(t.date) ?? 0) - t.amountCents);
    }
  }
  return (date) => byDate.get(date) ?? 0;
};

const spendLookupFor = (snapshot: Snapshot, dates: IsoDate[]) =>
  spendLookup(snapshot, dates.map(monthOf));

export const coversFrom = (snapshot: Snapshot, start: IsoDate): boolean => {
  const first = snapshot.transactions.map((t) => t.date).sort()[0];
  return first !== undefined && start >= first;
};

export const finish = (
  current: Cents[],
  reference: Cents[],
  xLabels: PaceComparison["xLabels"],
  referenceLabel: ReferenceLabel,
  referenceComplete: boolean,
): PaceComparison => {
  const spentCents = current.at(-1) ?? 0;
  const referenceToDateCents = reference[current.length - 1] ?? 0;
  return {
    current,
    reference,
    spentCents,
    referenceToDateCents,
    referenceTotalCents: reference.at(-1) ?? 0,
    deltaCents: spentCents - referenceToDateCents,
    xLabels,
    referenceLabel,
    referenceComplete,
  };
};

const weekly = (snapshot: Snapshot, today: IsoDate): PaceComparison => {
  const monday = mondayOf(today);
  const previous = addDays(monday, -WEEK_DAYS);
  const dates = [...daysFrom(previous, WEEK_DAYS), ...daysFrom(monday, WEEK_DAYS)];
  const spend = spendLookupFor(snapshot, dates);
  const elapsed = daysFrom(monday, WEEK_DAYS).filter((d) => d <= today);
  return finish(
    curveOf(elapsed.map(spend)),
    curveOf(daysFrom(previous, WEEK_DAYS).map(spend)),
    "weekday",
    { kind: "week", period: previous },
    coversFrom(snapshot, previous),
  );
};

const monthly = (snapshot: Snapshot, today: IsoDate, referenceMonth: IsoMonth): PaceComparison => {
  const month = monthOf(today);
  const spend = spendLookup(snapshot, [month, referenceMonth]);
  const current = curveOf(
    monthDays(month)
      .filter((d) => d <= today)
      .map(spend),
  );
  const reference = padTo(curveOf(monthDays(referenceMonth).map(spend)), monthLength(month) + 1);
  return finish(
    current,
    reference,
    "dayOfMonth",
    { kind: "month", period: referenceMonth },
    coversFrom(snapshot, `${referenceMonth}-01`),
  );
};

const usual = (snapshot: Snapshot, today: IsoDate): PaceComparison => {
  const pace = spendingPace(snapshot, today);
  return finish(
    pace.current,
    pace.average,
    "dayOfMonth",
    { kind: "usual", period: null },
    completeMonthsBefore(snapshot, monthOf(today), 1).length > 0,
  );
};

const yearly = (snapshot: Snapshot, today: IsoDate): PaceComparison => {
  const year = Number(today.slice(0, 4));
  const spend = spendLookup(snapshot, [...monthsOfYear(year), ...monthsOfYear(year - 1)]);
  const total = (month: IsoMonth): Cents => monthDays(month).reduce((sum, d) => sum + spend(d), 0);
  const elapsed = monthsOfYear(year).filter((m) => m <= monthOf(today));
  return finish(
    curveOf(elapsed.map(total)),
    curveOf(monthsOfYear(year - 1).map(total)),
    "month",
    { kind: "year", period: String(year - 1) },
    coversFrom(snapshot, `${year - 1}-01-01`),
  );
};

export const comparePace = (
  snapshot: Snapshot,
  today: IsoDate,
  mode: CompareMode,
): PaceComparison => {
  if (mode === "week") return weekly(snapshot, today);
  if (mode === "month") return monthly(snapshot, today, addMonths(monthOf(today), -1));
  if (mode === "monthLastYear") return monthly(snapshot, today, addMonths(monthOf(today), -12));
  if (mode === "usual") return usual(snapshot, today);
  return yearly(snapshot, today);
};

export const MODES: CompareMode[] = ["usual", "week", "month", "monthLastYear", "year"];

export const compareAvailability = (
  snapshot: Snapshot,
  today: IsoDate,
): Record<CompareMode, boolean> =>
  Object.fromEntries(
    MODES.map((mode) => [mode, comparePace(snapshot, today, mode).referenceComplete]),
  ) as Record<CompareMode, boolean>;
