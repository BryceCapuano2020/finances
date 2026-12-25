import { isExcluded } from "../budget/spend.ts";
import { addMonths, monthOf } from "../dates.ts";
import type { Cents, IsoDate, IsoMonth, Snapshot, Transaction } from "../domain.ts";
import { neverPostedIds } from "../flows/never-posted.ts";
import { personRows } from "./person.ts";

export const PERSON_MONTHS = 12;

export interface PersonMonth {
  month: IsoMonth;
  inCents: Cents;
  outCents: Cents;
}

export type Direction = "in" | "out";

export interface PersonSummary {
  leading: Direction;
  months: PersonMonth[];
  inCents: Cents;
  outCents: Cents;
  netCents: Cents;
  averageInCents: Cents;
  averageOutCents: Cents;
}

const sum = (amounts: Cents[]): Cents => amounts.reduce((total, c) => total + c, 0);

const monthly = (rows: Transaction[], today: IsoDate): PersonMonth[] =>
  Array.from({ length: PERSON_MONTHS }, (_, i) => {
    const month = addMonths(monthOf(today), i + 1 - PERSON_MONTHS);
    const amounts = rows.filter((t) => monthOf(t.date) === month).map((t) => t.amountCents);
    return {
      month,
      inCents: sum(amounts.filter((c) => c > 0)),
      outCents: sum(amounts.filter((c) => c < 0).map((c) => -c)),
    };
  });

const average = (complete: Cents[]): Cents =>
  complete.length === 0 ? 0 : Math.round(sum(complete) / complete.length);

export const personSummary = (snapshot: Snapshot, name: string, today: IsoDate): PersonSummary => {
  const never = neverPostedIds(snapshot);
  const moved = personRows(snapshot, name).filter((t) => !isExcluded(t) && !never.has(t.id));
  const months = monthly(moved, today);
  const inCents = sum(months.map((m) => m.inCents));
  const outCents = sum(months.map((m) => m.outCents));
  const first = moved.reduce((month, t) => (t.date < month ? t.date : month), today);
  const complete = months.slice(0, -1).filter((m) => m.month >= monthOf(first));
  return {
    leading: inCents > outCents ? "in" : "out",
    months,
    inCents,
    outCents,
    netCents: outCents - inCents,
    averageInCents: average(complete.map((m) => m.inCents)),
    averageOutCents: average(complete.map((m) => m.outCents)),
  };
};
