import type { PaceComparison } from "../budget/compare-pace.ts";
import { median } from "../budget/stats.ts";
import { addDays, monthEnd } from "../dates.ts";
import type { Cents, IsoDate, Snapshot } from "../domain.ts";
import { type Period, type PeriodKind, shiftPeriod } from "./period.ts";
import { daysOf, spendByDate } from "./spend.ts";

export type CompareTo = "usual" | "previous" | "lastYear";

const USUAL_COUNT: Record<PeriodKind, number> = { day: 8, week: 8, month: 6, year: 3 };
const DAYS_IN_WEEK = 7;
const DAYS_IN_YEAR_OF_WEEKS = 364;
const WEEKS_IN_YEAR = 52;
const X_LABELS: Record<PeriodKind, PaceComparison["xLabels"]> = {
  day: "weekday",
  week: "weekday",
  month: "dayOfMonth",
  year: "month",
};

type Spend = (date: IsoDate) => Cents;

const buckets = (period: Period): Array<{ start: IsoDate; end: IsoDate }> => {
  if (period.kind !== "year") return daysOf(period).map((d) => ({ start: d, end: d }));
  const year = period.start.slice(0, 4);
  return Array.from({ length: 12 }, (_, i) => {
    const month = `${year}-${String(i + 1).padStart(2, "0")}`;
    return { start: `${month}-01`, end: monthEnd(month) };
  });
};

const curve = (period: Period, spend: Spend, through: IsoDate): Cents[] => {
  let running = 0;
  const points = buckets(period)
    .filter((b) => b.start <= through)
    .map((b) => {
      for (let d = b.start; d <= b.end; d = addDays(d, 1)) running += spend(d);
      return running;
    });
  return [0, ...points];
};

const padTo = (values: Cents[], length: number): Cents[] =>
  values.length >= length || values.length === 0
    ? values
    : [...values, ...Array<Cents>(length - values.length).fill(values.at(-1) ?? 0)];

const lastYearOf = (period: Period): Period => {
  if (period.kind === "day") return shiftPeriod(period, -DAYS_IN_YEAR_OF_WEEKS);
  if (period.kind === "week") return shiftPeriod(period, -WEEKS_IN_YEAR);
  return shiftPeriod(period, period.kind === "month" ? -12 : -1);
};

const earlier = (period: Period, count: number): Period =>
  shiftPeriod(period, period.kind === "day" ? -count * DAYS_IN_WEEK : -count);

const covered = (snapshot: Snapshot, period: Period): boolean => {
  const first = snapshot.transactions.map((t) => t.date).sort()[0];
  return first !== undefined && period.start >= first;
};

interface References {
  periods: Period[];
  complete: boolean;
}

const referencesFor = (snapshot: Snapshot, period: Period, to: CompareTo): References => {
  if (to === "usual") {
    const periods = Array.from({ length: USUAL_COUNT[period.kind] }, (_, i) =>
      earlier(period, i + 1),
    ).filter((p) => covered(snapshot, p));
    return { periods, complete: periods.length > 0 };
  }
  const reference = to === "previous" ? shiftPeriod(period, -1) : lastYearOf(period);
  return { periods: [reference], complete: covered(snapshot, reference) };
};

const medianCurve = (curves: Cents[][], length: number): Cents[] =>
  curves.length === 0
    ? []
    : Array.from({ length }, (_, i) =>
        median(curves.map((c) => c[Math.min(i, c.length - 1)] ?? 0)),
      );

export const comparePeriod = (
  snapshot: Snapshot,
  period: Period,
  today: IsoDate,
  to: CompareTo,
): PaceComparison => {
  const { periods, complete } = referencesFor(snapshot, period, to);
  const spend = spendByDate(snapshot, [period, ...periods]);
  const current = curve(period, spend, today);
  const length = buckets(period).length + 1;
  const curves = periods.map((p) => curve(p, spend, p.end));
  const reference = to === "usual" ? medianCurve(curves, length) : padTo(curves[0] ?? [], length);
  const reference0 = periods[0];
  const spentCents = current.at(-1) ?? 0;
  const referenceToDateCents = reference[current.length - 1] ?? 0;
  return {
    current,
    reference,
    spentCents,
    referenceToDateCents,
    referenceTotalCents: reference.at(-1) ?? 0,
    deltaCents: spentCents - referenceToDateCents,
    xLabels: X_LABELS[period.kind],
    referenceLabel:
      to === "usual" || !reference0
        ? { kind: "usual", period: null }
        : { kind: period.kind === "day" ? "week" : period.kind, period: reference0.start },
    referenceComplete: complete,
  };
};

export const periodCompareAvailability = (
  snapshot: Snapshot,
  period: Period,
  _today: IsoDate,
): Record<CompareTo, boolean> => ({
  usual: referencesFor(snapshot, period, "usual").complete,
  previous: referencesFor(snapshot, period, "previous").complete,
  lastYear: referencesFor(snapshot, period, "lastYear").complete,
});
