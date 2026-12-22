import { daysBetween } from "../dates.ts";
import type { Transaction } from "../domain.ts";
import { SETTLES_PERCENT, within } from "./amounts.ts";
import { cycleDays } from "./cadence.ts";
import { normalizePayee, payeeMatches } from "./payee.ts";
import type { ScheduleEntry } from "./types.ts";

const SAME_PRICE_PERCENT = 10;
const MAX_GAP_CYCLES = 2;

const isOnlyEntryFor = (entry: ScheduleEntry, owned: ScheduleEntry[]): boolean => {
  const mine = new Set(entry.payees.map(normalizePayee));
  return !owned.some(
    (other) => other.id !== entry.id && other.payees.some((p) => mine.has(normalizePayee(p))),
  );
};

/** Whether a found bill is an entry's new price: the old one stopped when this one started. */
export const isNewPrice = (
  found: ScheduleEntry,
  entry: ScheduleEntry,
  owned: ScheduleEntry[],
  rows: Transaction[],
): boolean => {
  if (found.amountCents > 0 || entry.amountCents > 0) return false;
  // Beside another entry a new price cannot be offered as an edit, but a dismissal still holds.
  const only = isOnlyEntryFor(entry, owned);
  if (!only && entry.state !== "dismissed") return false;
  const named = rows.filter(
    (t) => t.amountCents < 0 && payeeMatches(entry.payees, t) && payeeMatches(found.payees, t),
  );
  const first = named.find((t) => within(t.amountCents, found.amountCents, SAME_PRICE_PERCENT));
  if (!first) return false;
  const old = named.filter((t) => within(t.amountCents, entry.amountCents, SETTLES_PERCENT));
  const last = old.at(-1);
  if (!last) return only && entry.endsOn === null;
  const gap = daysBetween(last.date, first.date);
  return gap >= 0 && gap <= MAX_GAP_CYCLES * cycleDays(entry.cadence);
};
