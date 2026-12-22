import { addDays } from "../dates.ts";
import type { IsoDate, Transaction } from "../domain.ts";
import { SETTLES_PERCENT, within } from "./amounts.ts";
import { cycleDays } from "./cadence.ts";
import { dueCalendar } from "./due-calendar.ts";
import { byName } from "./lookup.ts";
import { onDueDate, sharesMainWords } from "./namesake.ts";
import { knownPayees, namesOf } from "./payee.ts";
import { tookOver } from "./payers.ts";
import { isNewPrice } from "./replaced.ts";
import { bankText } from "./series.ts";
import type { ScheduleEntry } from "./types.ts";

/** Whether the owner already has what was found, under any of its names. */
export const ownedMatcher = (owned: ScheduleEntry[], rows: Transaction[], today: IsoDate) => {
  const rowsNamed = byName(rows, namesOf);
  const calendar = dueCalendar(rows, today);
  const paidTo = new Map(owned.map((e) => [e, rowsNamed(knownPayees(e.payees))]));

  const isQuiet = (entry: ScheduleEntry) => {
    const since = addDays(today, -Math.ceil(cycleDays(entry.cadence)));
    return !(paidTo.get(entry) ?? []).some((t) => t.date >= since);
  };

  return (found: ScheduleEntry): boolean => {
    const own = rowsNamed(knownPayees(found.payees));
    return owned.some((entry) => {
      if (isNewPrice(found, entry, owned, rowsNamed(knownPayees(entry.payees)))) return true;
      if (Math.sign(found.amountCents) !== Math.sign(entry.amountCents)) return false;
      const sameAmount =
        found.amountVaries ||
        entry.amountVaries ||
        within(found.amountCents, entry.amountCents, SETTLES_PERCENT);
      if (!sameAmount) return false;
      const theirs = paidTo.get(entry) ?? [];
      const mine = new Set(theirs);
      if (own.some((t) => mine.has(t))) return true;
      const namesake = found.payees.some((a) => entry.payees.some((b) => sharesMainWords(a, b)));
      if (namesake && own.some((t) => onDueDate(calendar, entry, t))) return true;
      const gone = entry.state === "dismissed" || isQuiet(entry);
      const texts = new Set(theirs.map(bankText).filter(Boolean));
      return gone && own.some((t) => texts.has(bankText(t))) && tookOver(theirs, own);
    });
  };
};
