import { monthOf } from "../dates.ts";
import type { Cents, IsoDate, IsoMonth, Snapshot } from "../domain.ts";
import { rowsSince } from "./older-range.ts";
import { countedIn, expenseTransactions, UNCATEGORIZED } from "./spend.ts";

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
  referenceToDateIsTotal: boolean;
}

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
  const expenses = expenseTransactions(snapshot, true);
  const byDate = new Map<IsoDate, Cents>();
  for (const month of new Set(months)) {
    for (const t of countedIn(expenses, month)) {
      byDate.set(t.date, (byDate.get(t.date) ?? 0) - t.amountCents);
    }
  }
  return (date) => byDate.get(date) ?? 0;
};

export const spendLookupByCategory = (
  snapshot: Snapshot,
  months: IsoMonth[],
): Map<string, (date: IsoDate) => Cents> => {
  const expenses = expenseTransactions(snapshot, true);
  const known = new Set(snapshot.categories.map((c) => c.id));
  const byCategory = new Map<string, Map<IsoDate, Cents>>();
  for (const month of new Set(months)) {
    for (const t of countedIn(expenses, month)) {
      const id = known.has(t.categoryId ?? "") ? (t.categoryId ?? "") : UNCATEGORIZED;
      const days = byCategory.get(id) ?? new Map<IsoDate, Cents>();
      days.set(t.date, (days.get(t.date) ?? 0) - t.amountCents);
      byCategory.set(id, days);
    }
  }
  return new Map([...byCategory].map(([id, days]) => [id, (date: IsoDate) => days.get(date) ?? 0]));
};

export const coversFrom = (snapshot: Snapshot, start: IsoDate, windowStart?: IsoDate): boolean => {
  const first = rowsSince(snapshot);
  if (first === undefined) return false;
  const from = windowStart ? [windowStart, `${monthOf(first)}-01`].sort()[1] : first;
  return start >= (from ?? first);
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
  const referenceTotalCents = reference.at(-1) ?? 0;
  return {
    current,
    reference,
    spentCents,
    referenceToDateCents,
    referenceTotalCents,
    deltaCents: spentCents - referenceToDateCents,
    xLabels,
    referenceLabel,
    referenceComplete,
    referenceToDateIsTotal: referenceToDateCents === referenceTotalCents,
  };
};

export const projectedCurve = (current: Cents[], reference: Cents[]): Cents[] | null => {
  const today = current.length - 1;
  const base = reference[today];
  if (base === undefined || reference.length <= current.length) return null;
  const spent = current[today] ?? 0;
  return reference.slice(today).map((cents) => spent + cents - base);
};
