import { addDays } from "../dates.ts";
import type { IsoDate, Transaction } from "../domain.ts";
import { dueDates } from "./cadence.ts";
import { payeeMatches } from "./payee.ts";
import { settle } from "./settle.ts";
import type { ScheduleEntry } from "./types.ts";

const FIRST_DAY = "1970-01-01";

const hasPayment = (
  entry: ScheduleEntry,
  stored: ScheduleEntry[],
  transactions: Transaction[],
  today: IsoDate,
) =>
  transactions.some(
    (t) =>
      !t.pending &&
      t.date <= today &&
      Math.sign(t.amountCents) === Math.sign(entry.amountCents) &&
      payeeMatches(entry.payees, t),
  ) ||
  settle([...stored, entry], transactions, FIRST_DAY, today, today).some(
    (due) => due.entryId === entry.id && due.payments.length > 0,
  );

const datesPassed = (entry: ScheduleEntry, today: IsoDate) =>
  dueDates(entry, entry.anchor, addDays(today, -1)).length;

export const addedCountsFrom = (
  entry: ScheduleEntry,
  stored: ScheduleEntry[],
  transactions: Transaction[],
  today: IsoDate,
): IsoDate | null =>
  (entry.endsOn === null || entry.endsOn >= today) &&
  datesPassed(entry, today) > 1 &&
  !hasPayment(entry, stored, transactions, today)
    ? today
    : null;
