import { coversFrom, curveOf, finish, type PaceComparison } from "../budget/compare-pace.ts";
import { median } from "../budget/stats.ts";
import { monthEnd } from "../dates.ts";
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

const curve = (period: Period, spend: Spend, through: IsoDate): Cents[] =>
  curveOf(
    buckets(period)
      .filter((b) => b.start <= through)
      .map((b) =>
        daysOf({ ...period, start: b.start, end: b.end }).reduce((s, d) => s + spend(d), 0),
      ),
  );

const lastYearOf = (period: Period): Period => {
  if (period.kind === "day") return shiftPeriod(period, -DAYS_IN_YEAR_OF_WEEKS);
  if (period.kind === "week") return shiftPeriod(period, -WEEKS_IN_YEAR);
  return shiftPeriod(period, period.kind === "month" ? -12 : -1);
};

const earlier = (period: Period, count: number): Period =>
  shiftPeriod(period, period.kind === "day" ? -count * DAYS_IN_WEEK : -count);

interface References {
  periods: Period[];
  complete: boolean;
}

const referencesFor = (
  snapshot: Snapshot,
  period: Period,
  to: CompareTo,
  today: IsoDate,
  windowStart?: IsoDate,
): References => {
  const finished = (p: Period) => p.end <= today && coversFrom(snapshot, p.start, windowStart);
  if (to === "usual") {
    const periods = Array.from({ length: USUAL_COUNT[period.kind] }, (_, i) =>
      earlier(period, i + 1),
    ).filter(finished);
    return { periods, complete: periods.length > 0 };
  }
  const reference = to === "previous" ? shiftPeriod(period, -1) : lastYearOf(period);
  return { periods: [reference], complete: finished(reference) };
};

const fitTo = (curve: Cents[], length: number): Cents[] =>
  Array.from({ length }, (_, i) =>
    i === length - 1 ? (curve.at(-1) ?? 0) : (curve[Math.min(i, curve.length - 1)] ?? 0),
  );

const medianCurve = (curves: Cents[][], length: number): Cents[] =>
  curves.length === 0
    ? []
    : Array.from({ length }, (_, i) => median(curves.map((c) => fitTo(c, length)[i] ?? 0)));

export const comparePeriod = (
  snapshot: Snapshot,
  period: Period,
  today: IsoDate,
  to: CompareTo,
  windowStart?: IsoDate,
): PaceComparison => {
  const { periods, complete } = referencesFor(snapshot, period, to, today, windowStart);
  const spend = spendByDate(snapshot, [period, ...periods]);
  const current = curve(period, spend, today);
  const length = buckets(period).length + 1;
  const curves = periods.map((p) => curve(p, spend, p.end));
  const reference = to === "usual" ? medianCurve(curves, length) : fitTo(curves[0] ?? [], length);
  const first = periods[0];
  const label: PaceComparison["referenceLabel"] =
    to === "usual" || !first
      ? { kind: "usual", period: null }
      : { kind: period.kind, period: first.start };
  return finish(current, reference, X_LABELS[period.kind], label, complete);
};

export const periodCompareAvailability = (
  snapshot: Snapshot,
  period: Period,
  today: IsoDate,
  windowStart?: IsoDate,
): Record<CompareTo, boolean> => ({
  usual: referencesFor(snapshot, period, "usual", today, windowStart).complete,
  previous: referencesFor(snapshot, period, "previous", today, windowStart).complete,
  lastYear: referencesFor(snapshot, period, "lastYear", today, windowStart).complete,
});
