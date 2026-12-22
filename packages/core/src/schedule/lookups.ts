import { addDays, dayNumber } from "../dates.ts";
import type { IsoDate, Transaction } from "../domain.ts";
import { sourceMerchantOf } from "../merchant/source.ts";
import { dueDates } from "./cadence.ts";
import { normalizePayee } from "./payee.ts";
import type { ScheduleEntry } from "./types.ts";

/** Further than any payment can be from the due date it settles. */
const MARGIN_DAYS = 40;

export interface NearDue {
  dueOn: IsoDate;
  /** Days from the row to the due date, negative when the row came after it. */
  days: number;
}

/** What matching asks over and over, worked out once per call. */
export interface Lookups {
  /** The rows any of these payees is named on, in the order given. */
  named(payees: string[]): Transaction[];
  /** The due dates from `before` days before a row's date to `after` days after it. */
  near(entry: ScheduleEntry, date: IsoDate, before: number, after: number): NearDue[];
}

const indexed = (rows: Transaction[]) => {
  const byPayee = new Map<string, number[]>();
  rows.forEach((t, i) => {
    for (const name of new Set([sourceMerchantOf(t), t.merchant].map(normalizePayee))) {
      const found = byPayee.get(name);
      if (found) found.push(i);
      else byPayee.set(name, [i]);
    }
  });
  return byPayee;
};

export const lookups = (rows: Transaction[]): Lookups => {
  const byPayee = indexed(rows);
  const days = rows.map((t) => t.date).sort();
  const first = addDays(days[0] ?? "1970-01-01", -MARGIN_DAYS);
  const last = addDays(days.at(-1) ?? "1970-01-01", MARGIN_DAYS);
  const numbers = new Map<IsoDate, number>();
  const numberOf = (date: IsoDate) => {
    const known = numbers.get(date) ?? dayNumber(date);
    numbers.set(date, known);
    return known;
  };
  const calendars = new Map<ScheduleEntry, { dueOn: IsoDate; day: number }[]>();
  const calendar = (entry: ScheduleEntry) => {
    const known =
      calendars.get(entry) ??
      dueDates(entry, first, last).map((dueOn) => ({ dueOn, day: numberOf(dueOn) }));
    calendars.set(entry, known);
    return known;
  };
  return {
    named(payees) {
      const at = new Set(
        payees.map(normalizePayee).flatMap((name) => (name ? (byPayee.get(name) ?? []) : [])),
      );
      return [...at].sort((a, b) => a - b).map((i) => rows[i] as Transaction);
    },
    near(entry, date, before, after) {
      const at = numberOf(date);
      const found: NearDue[] = [];
      for (const { dueOn, day } of calendar(entry)) {
        const gap = day - at;
        if (gap >= -before && gap <= after) found.push({ dueOn, days: gap });
      }
      return found;
    },
  };
};
