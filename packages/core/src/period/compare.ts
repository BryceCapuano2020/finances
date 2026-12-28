import {
  coversFrom,
  curveOf,
  finish,
  type PaceComparison,
  spendLookupByCategory,
} from "../budget/compare-pace.ts";
import { memoAverages, proratedAverages } from "../budget/figures.ts";
import { olderStart } from "../budget/older-range.ts";
import { completeMonthsBefore } from "../budget/spend.ts";
import { median } from "../budget/stats.ts";
import { monthEnd, monthOf } from "../dates.ts";
import type { Cents, IsoDate, Snapshot } from "../domain.ts";
import { type Period, type PeriodKind, periodOf, shiftPeriod } from "./period.ts";
import { daysOf, monthsOf, spendByDate } from "./spend.ts";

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
  // Older totals carry whole years. Shorter periods are drawn by day, from the loaded rows.
  const since = period.kind === "year" ? olderStart(snapshot) : undefined;
  const earliest = to === "usual" || !since ? since : `${monthOf(since)}-01`;
  const finished = (p: Period) =>
    p.end <= today && (earliest ? p.start >= earliest : coversFrom(snapshot, p.start, windowStart));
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

export const NORMAL_MONTHS = 6;

const usualMonth = (snapshot: Snapshot, period: Period, length: number): Cents[] => {
  const periods = completeMonthsBefore(snapshot, monthOf(period.start), NORMAL_MONTHS).map((m) =>
    periodOf("month", `${m}-01`),
  );
  const lookups = spendLookupByCategory(snapshot, periods.flatMap(monthsOf));
  const total = Array.from({ length }, () => 0);
  for (const spend of lookups.values()) {
    const curves = periods.map((p) => curve(p, spend, p.end));
    medianCurve(curves, length).forEach((cents, i) => {
      total[i] = (total[i] ?? 0) + cents;
    });
  }
  return total;
};

const usualRated = (snapshot: Snapshot, period: Period, today: IsoDate): Cents[] => {
  const averagesOf = memoAverages(snapshot, today);
  let top = 0;
  return [
    0,
    ...buckets(period).map((b) => {
      const cents = [...proratedAverages(averagesOf, period.start, b.end, today).values()].reduce(
        (total, a) => total + a.avgCents,
        0,
      );
      top = Math.max(top, cents);
      return top;
    }),
  ];
};

// What was spent in the period up to today, without working out any comparison line.
export const periodSpentCents = (snapshot: Snapshot, period: Period, today: IsoDate): Cents =>
  curve(period, spendByDate(snapshot, [period]), today).at(-1) ?? 0;

const comparisons = new WeakMap<Snapshot, Map<string, PaceComparison>>();

// The hero, the strip and the projection ask for the same comparison on one
// render. Work it out once per snapshot.
export const comparePeriod = (
  snapshot: Snapshot,
  period: Period,
  today: IsoDate,
  to: CompareTo,
  windowStart?: IsoDate,
): PaceComparison => {
  const known = comparisons.get(snapshot) ?? new Map<string, PaceComparison>();
  comparisons.set(snapshot, known);
  const key = [period.kind, period.start, period.end, today, to, windowStart].join("|");
  const hit = known.get(key);
  if (hit) return hit;
  const comparison = deriveComparison(snapshot, period, today, to, windowStart);
  known.set(key, comparison);
  return comparison;
};

const deriveComparison = (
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
  const reference =
    to !== "usual"
      ? fitTo(periods[0] ? curve(periods[0], spend, periods[0].end) : [], length)
      : periods.length === 0
        ? []
        : period.kind === "month"
          ? usualMonth(snapshot, period, length)
          : usualRated(snapshot, period, today);
  const first = periods[0];
  const label: PaceComparison["referenceLabel"] =
    to === "usual" || !first
      ? { kind: "usual", period: null }
      : { kind: period.kind, period: first.start };
  return finish(current, reference, X_LABELS[period.kind], label, complete);
};

/** The comparison ending on the spent figure another screen shows for the same period. */
export const pinSpent = (cmp: PaceComparison, spentCents: number): PaceComparison => ({
  ...cmp,
  current: [...cmp.current.slice(0, -1), spentCents],
  spentCents,
  deltaCents: cmp.deltaCents + spentCents - cmp.spentCents,
});

/** A projection of the exact figure, moved to start from the pinned one. */
export const pinProjected = (
  projectedCents: number | null,
  exact: PaceComparison,
  pinned: PaceComparison,
): number | null =>
  projectedCents === null ? null : projectedCents + pinned.spentCents - exact.spentCents;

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
