import { addDays } from "../dates.ts";
import type { Cents, IsoDate } from "../domain.ts";
import { SHIFT_DAYS } from "./calendar.ts";
import type { Due } from "./types.ts";

export const unpaidCents = (due: Due): Cents => Math.max(0, due.expectedCents - due.paidCents);

export const overpaidCents = (due: Due): Cents => Math.max(0, due.paidCents - due.expectedCents);

const inRange = (d: Due, from: IsoDate, to: IsoDate) => d.dueOn >= from && d.dueOn <= to;

const isBill = (d: Due) => d.kind !== "paycheck";

export const nextPaycheck = (dues: Due[], today: IsoDate): Due | null => {
  const oldest = addDays(today, -SHIFT_DAYS);
  const expected = dues
    .filter((d) => !isBill(d) && d.status !== "paid" && d.dueOn >= oldest)
    .sort((a, b) => a.dueOn.localeCompare(b.dueOn));
  return expected[0] ?? null;
};

/** Bills and subscriptions still to pay. */
export const unpaid = (dues: Due[], from: IsoDate, to: IsoDate): Due[] =>
  dues.filter((d) => isBill(d) && d.status !== "paid" && !d.cleared && inRange(d, from, to));

/** The Bills header. Paid counts each bill up to its expected amount, so it is part of the total. */
export const billTotals = (dues: Due[], from: IsoDate, to: IsoDate) => {
  const bills = dues.filter((d) => isBill(d) && inRange(d, from, to));
  const sum = (cents: (d: Due) => Cents) => bills.reduce((total, d) => total + cents(d), 0);
  return {
    totalCents: sum((d) => d.expectedCents),
    paidCents: sum((d) => Math.min(d.paidCents, d.expectedCents)),
    leftCents: sum((d) => (d.cleared ? 0 : unpaidCents(d))),
  };
};
