import type { Cents, IsoDate, IsoMonth, Snapshot } from "../domain.ts";
import { countedIn, expenseTransactions } from "./spend.ts";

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

export const coversFrom = (snapshot: Snapshot, start: IsoDate, windowStart?: IsoDate): boolean => {
  const from = windowStart ?? snapshot.transactions.map((t) => t.date).sort()[0];
  return from !== undefined && start >= from;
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
