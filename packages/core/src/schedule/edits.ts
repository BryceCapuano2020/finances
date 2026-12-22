import { addDays } from "../dates.ts";
import type { IsoDate, Transaction } from "../domain.ts";
import { sourceMerchantOf } from "../merchant/source.ts";
import { SETTLES_PERCENT, within } from "./amounts.ts";
import { byDay, cycleDays, windowDays } from "./cadence.ts";
import { SHIFT_DAYS } from "./calendar.ts";
import { type Lookups, lookups } from "./lookups.ts";
import { normalizePayee, payeeMatches } from "./payee.ts";
import { settle } from "./settle.ts";
import type { Due, ProposedEdit, ScheduleEntry } from "./types.ts";

const MISSED_TO_END = 3;
const SAME_PRICE_PERCENT = 10;

const priceChange = (
  entry: ScheduleEntry,
  dues: Due[],
  dateOf: Map<string, IsoDate>,
  today: IsoDate,
): ProposedEdit | null => {
  if (entry.amountVaries || entry.amountCents > 0) return null;
  const paid = dues.filter((d) => d.payments.length > 0);
  const latest = paid.at(-1);
  if (!latest || latest.payments.length > 1) return null;
  if (within(latest.paidCents, entry.amountCents, SETTLES_PERCENT)) return null;
  // A smaller payment may be the first of two parts until its window has passed.
  const waiting = today <= addDays(latest.dueOn, windowDays(entry.cadence));
  if (latest.paidCents < Math.abs(entry.amountCents) && waiting) return null;
  let first = latest;
  for (const due of paid.slice(0, -1).reverse()) {
    if (!within(due.paidCents, latest.paidCents, SAME_PRICE_PERCENT)) break;
    first = due;
  }
  const since = dateOf.get(first.payments[0]?.transactionId ?? "") ?? today;
  return { entryId: entry.id, reason: "amount", amountCents: -latest.paidCents, since };
};

const ended = (entry: ScheduleEntry, dues: Due[]): ProposedEdit | null => {
  const past = dues.filter((d) => d.status !== "due");
  const last = past.slice(-MISSED_TO_END);
  if (last.length < MISSED_TO_END || last.some((d) => d.payments.length > 0)) return null;
  const paid = past.filter((d) => d.payments.length > 0).at(-1);
  const endsOn = paid && paid.dueOn > entry.anchor ? paid.dueOn : entry.anchor;
  return { entryId: entry.id, reason: "ended", endsOn };
};

/**
 * An entry gone quiet while another name pays its amount, on its date, from its account. A name
 * another listed entry answers to is taken, and a name that keeps paying beats a one-off.
 */
export const renamedTo = (
  entry: ScheduleEntry,
  rows: Transaction[],
  today: IsoDate,
  entries: ScheduleEntry[],
  found: Lookups,
): Transaction | undefined => {
  const quietSince = addDays(today, -Math.ceil(cycleDays(entry.cadence)));
  if (found.named(entry.payees).some((t) => t.date >= quietSince)) return undefined;
  const others = entries.filter((e) => e.id !== entry.id && e.state !== "suggested");
  const isSimilar = (t: Transaction) =>
    // The amount rules most rows out, so it is asked first.
    within(t.amountCents, entry.amountCents, SAME_PRICE_PERCENT) &&
    Math.sign(t.amountCents) === Math.sign(entry.amountCents) &&
    (entry.accountId === null || t.accountId === entry.accountId) &&
    (entry.categoryId === null || t.categoryId === entry.categoryId) &&
    found.near(entry, t.date, SHIFT_DAYS, SHIFT_DAYS).length > 0 &&
    !others.some((other) => payeeMatches(other.payees, t));
  // Only a recent row can be the new name, so most entries never read the whole history.
  const recent = rows.filter((t) => t.date >= quietSince && isSimilar(t));
  if (recent.length === 0) return undefined;
  const similar = rows.filter(isSimilar);
  const paidUnder = new Map<string, number>();
  for (const t of similar)
    for (const name of new Set([sourceMerchantOf(t), t.merchant].map(normalizePayee)))
      paidUnder.set(name, (paidUnder.get(name) ?? 0) + 1);
  // A name that normalizes to nothing matches no payee, so it counts for none.
  const times = (t: Transaction) => {
    const name = normalizePayee(t.merchant);
    return name ? (paidUnder.get(name) ?? 0) : 0;
  };
  return recent.sort((a, b) => times(a) - times(b)).at(-1);
};

/** The rows that have posted, oldest first. */
export const posted = (transactions: Transaction[], today: IsoDate): Transaction[] =>
  transactions
    .filter((t) => !t.pending && t.date <= today)
    .sort((a, b) => byDay(a.date, b.date) || a.id.localeCompare(b.id));

/** The edits, from the posted rows and the dues settled from the first of them up to today. */
export const editsFrom = (
  entries: ScheduleEntry[],
  rows: Transaction[],
  dues: Due[],
  today: IsoDate,
): ProposedEdit[] => {
  const dateOf = new Map(rows.map((t) => [t.id, t.date]));
  const found = lookups(rows);
  return entries
    .filter((e) => e.state === "confirmed" && (e.endsOn === null || e.endsOn >= today))
    .flatMap((entry): ProposedEdit[] => {
      const named = renamedTo(entry, rows, today, entries, found);
      if (named) return [{ entryId: entry.id, reason: "payee", payee: named.merchant }];
      const own = dues.filter((d) => d.entryId === entry.id);
      const change = priceChange(entry, own, dateOf, today) ?? ended(entry, own);
      return change ? [change] : [];
    });
};

/** Changes offered to confirmed entries. Nothing is applied here. */
export const proposeEdits = (
  entries: ScheduleEntry[],
  transactions: Transaction[],
  today: IsoDate,
): ProposedEdit[] => {
  const rows = posted(transactions, today);
  const dues = settle(entries, rows, rows[0]?.date ?? today, today, today);
  return editsFrom(entries, rows, dues, today);
};
