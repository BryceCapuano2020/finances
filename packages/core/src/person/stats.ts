import { isExcluded } from "../budget/spend.ts";
import { addMonths, monthOf } from "../dates.ts";
import type { Cents, IsoDate, IsoMonth, Snapshot, Transaction } from "../domain.ts";
import { neverPostedIds } from "../flows/never-posted.ts";
import { apportionShown, totalShownCents } from "../views/rounding.ts";
import { personRows } from "./person.ts";

export const PERSON_MONTHS = 12;
const MONTHS_TO_AVERAGE = 3;

export interface PersonMonth {
  month: IsoMonth;
  inCents: Cents;
  outCents: Cents;
}

export type Direction = "in" | "out";

export interface PersonSummary {
  leading: Direction;
  sides: Direction[];
  months: PersonMonth[];
  inCents: Cents;
  outCents: Cents;
  netCents: Cents;
  averageInCents: Cents | null;
  averageOutCents: Cents | null;
}

const sum = (amounts: Cents[]): Cents => amounts.reduce((total, c) => total + c, 0);

const monthly = (rows: Transaction[], today: IsoDate): PersonMonth[] =>
  Array.from({ length: PERSON_MONTHS }, (_, i) => {
    const month = addMonths(firstShown(today), i);
    const amounts = rows.filter((t) => monthOf(t.date) === month).map((t) => t.amountCents);
    return {
      month,
      inCents: sum(amounts.filter((c) => c > 0)),
      outCents: sum(amounts.filter((c) => c < 0).map((c) => -c)),
    };
  });

const average = (complete: Cents[]): Cents | null =>
  complete.length < MONTHS_TO_AVERAGE ? null : Math.round(sum(complete) / complete.length);

const movedRows = (snapshot: Snapshot, name: string): Transaction[] => {
  const never = neverPostedIds(snapshot);
  return personRows(snapshot, name).filter((t) => !isExcluded(t) && !never.has(t.id));
};

const firstShown = (today: IsoDate): IsoMonth => addMonths(monthOf(today), 1 - PERSON_MONTHS);

export const personStartKnown = (snapshot: Snapshot, name: string, today: IsoDate): boolean =>
  !snapshot.older || movedRows(snapshot, name).some((t) => monthOf(t.date) < firstShown(today));

export const personSummary = (snapshot: Snapshot, name: string, today: IsoDate): PersonSummary => {
  const moved = movedRows(snapshot, name);
  const months = monthly(moved, today);
  const inCents = sum(months.map((m) => m.inCents));
  const outCents = sum(months.map((m) => m.outCents));
  const first = moved.reduce((month, t) => (t.date < month ? t.date : month), today);
  const complete = personStartKnown(snapshot, name, today)
    ? months.slice(0, -1).filter((m) => m.month >= monthOf(first))
    : [];
  return {
    leading: inCents > outCents ? "in" : "out",
    sides: [...(inCents > 0 ? (["in"] as const) : []), ...(outCents > 0 ? (["out"] as const) : [])],
    months,
    inCents,
    outCents,
    netCents: outCents - inCents,
    averageInCents: average(complete.map((m) => m.inCents)),
    averageOutCents: average(complete.map((m) => m.outCents)),
  };
};

export const personFigures = ({ inCents, outCents }: PersonSummary, whole: boolean) => {
  const exact = [-inCents, outCents];
  const [back = 0, sent = 0] = apportionShown(exact, whole, totalShownCents(exact, whole));
  return { inCents: 0 - back, outCents: sent, netCents: back + sent };
};
