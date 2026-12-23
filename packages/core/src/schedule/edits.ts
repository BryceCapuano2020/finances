import { isTransfer } from "../categorize/category-kind.ts";
import { addDays, daysBetween } from "../dates.ts";
import type { Category, IsoDate, Transaction } from "../domain.ts";
import { SETTLES_PERCENT, within } from "./amounts.ts";
import { cycleDays, owedFrom, windowDays } from "./cadence.ts";
import { atAnEarlierAmount } from "./candidates.ts";
import { dueCalendar } from "./due-calendar.ts";
import { byName } from "./lookup.ts";
import { onDueDate, sharesMainWords } from "./namesake.ts";
import { knownPayees, namesOf, normalizePayee } from "./payee.ts";
import { settler } from "./settle.ts";
import type { Due, ProposedEdit, ScheduleEntry } from "./types.ts";

const MISSED_TO_END = 3;
const TIMES_TO_OFFER = 2;
const SAME_PRICE_PERCENT = 10;
const TRANSFER_GAP_DAYS = 5;
const CARD_PAYMENT = "LOAN_PAYMENTS_CREDIT_CARD_PAYMENT";

const movesMoney = (rows: Transaction[], categories: Category[]) => {
  const byId = new Map(categories.map((c) => [c.id, c]));
  const marked = (t: Transaction): boolean =>
    t.providerCategory === CARD_PAYMENT ||
    isTransfer(byId.get(t.categoryId ?? "")) ||
    (t.categoryId === null && (t.providerCategory?.startsWith("TRANSFER_") ?? false));
  const legs = rows.filter(marked);
  return (t: Transaction): boolean =>
    marked(t) ||
    (t.categoryId === null &&
      legs.some(
        (leg) =>
          leg.amountCents === -t.amountCents &&
          leg.accountId !== t.accountId &&
          Math.abs(daysBetween(leg.date, t.date)) <= TRANSFER_GAP_DAYS,
      ));
};

const priceChange = (
  entry: ScheduleEntry,
  dues: Due[],
  dateOf: Map<string, IsoDate>,
  today: IsoDate,
): ProposedEdit | null => {
  if (entry.amountVaries) return null;
  const paid = dues.filter((d) => d.payments.length > 0);
  const latest = paid.at(-1);
  if (!latest || latest.payments.length > 1) return null;
  const paidOn = dateOf.get(latest.payments[0]?.transactionId ?? "") ?? today;
  if (atAnEarlierAmount(entry, latest.dueOn, paidOn)) return null;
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
  const amountCents = Math.sign(entry.amountCents) * latest.paidCents;
  return { entryId: entry.id, reason: "amount", amountCents, since };
};

const ended = (entry: ScheduleEntry, dues: Due[]): ProposedEdit | null => {
  const past = dues.filter((d) => d.status !== "due");
  const last = past.slice(-MISSED_TO_END);
  if (last.length < MISSED_TO_END || last.some((d) => d.payments.length > 0)) return null;
  const paid = past.filter((d) => d.payments.length > 0).at(-1);
  const first = owedFrom(entry);
  const endsOn = paid && paid.dueOn > first ? paid.dueOn : first;
  return { entryId: entry.id, reason: "ended", endsOn };
};

/**
 * An entry gone quiet while another name pays its amount, on its date, from its account. A name
 * another listed entry answers to is taken, and a name that keeps paying beats a one-off.
 */
const renameFinder = (
  rows: Transaction[],
  today: IsoDate,
  entries: ScheduleEntry[],
  categories: Category[],
  refused: (entry: ScheduleEntry, name: string) => boolean,
) => {
  const moved = movesMoney(rows, categories);
  const rowsNamed = byName(rows, namesOf);
  const listedAs = byName(
    entries.filter((e) => e.state !== "suggested"),
    (e) => knownPayees(e.payees),
  );
  const calendar = dueCalendar(rows, today);
  return (entry: ScheduleEntry): Transaction | undefined => {
    const quietSince = addDays(today, -Math.ceil(cycleDays(entry.cadence)));
    if (rowsNamed(knownPayees(entry.payees)).some((t) => t.date >= quietSince)) return undefined;
    const named = new Map<string, boolean>();
    const sharesName = (merchant: string) => {
      const known = named.get(merchant);
      if (known !== undefined) return known;
      const shares = entry.payees.some((payee) => sharesMainWords(payee, merchant));
      named.set(merchant, shares);
      return shares;
    };
    const namesake = (t: Transaction) =>
      within(t.amountCents, entry.amountCents, SETTLES_PERCENT) && sharesName(t.merchant);
    const lookalike = (t: Transaction) =>
      (entry.accountId === null || t.accountId === entry.accountId) &&
      (entry.categoryId === null || t.categoryId === entry.categoryId) &&
      within(t.amountCents, entry.amountCents, SAME_PRICE_PERCENT);
    const similar = rows.filter(
      (t) =>
        Math.sign(t.amountCents) === Math.sign(entry.amountCents) &&
        (namesake(t) || lookalike(t)) &&
        onDueDate(calendar, entry, t) &&
        !moved(t) &&
        !refused(entry, t.merchant) &&
        !listedAs(namesOf(t)).some((other) => other.id !== entry.id),
    );
    const paidAs = new Map<string, number>();
    for (const t of similar) {
      for (const name of new Set(namesOf(t))) paidAs.set(name, (paidAs.get(name) ?? 0) + 1);
    }
    const times = (t: Transaction) => paidAs.get(normalizePayee(t.merchant)) ?? 0;
    const rank = (t: Transaction) => (namesake(t) ? rows.length : 0) + times(t);
    return similar
      .filter((t) => t.date >= quietSince && (namesake(t) || times(t) >= TIMES_TO_OFFER))
      .sort((a, b) => rank(a) - rank(b))
      .at(-1);
  };
};

const booked = (transactions: Transaction[], today: IsoDate) =>
  transactions
    .filter((t) => !t.pending && t.date <= today)
    .sort((a, b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id));

const current = (entries: ScheduleEntry[], today: IsoDate) =>
  entries.filter((e) => e.state === "confirmed" && (e.endsOn === null || e.endsOn >= today));

const offerable = (
  rows: Transaction[],
  today: IsoDate,
  entries: ScheduleEntry[],
  categories: Category[],
) =>
  renameFinder(rows, today, entries, categories, (entry, payee) =>
    turnedDown(entry, { entryId: entry.id, reason: "payee", payee }),
  );

export const offeredPayees = (
  entries: ScheduleEntry[],
  transactions: Transaction[],
  today: IsoDate,
  categories: Category[],
): string[] => {
  const renamed = offerable(booked(transactions, today), today, entries, categories);
  return current(entries, today).flatMap((e) => renamed(e)?.merchant ?? []);
};

const turnedDown = (entry: ScheduleEntry, edit: ProposedEdit): boolean =>
  entry.dismissedEdits.some(({ reason, value }) => {
    if (edit.reason === "payee") return reason === "payee" && value === normalizePayee(edit.payee);
    const offered = edit.reason === "amount" ? edit.amountCents : edit.endsOn;
    return reason === edit.reason && value === offered;
  });

/** Changes offered to confirmed entries. Nothing is applied here. */
export const editsFrom = (
  entries: ScheduleEntry[],
  transactions: Transaction[],
  today: IsoDate,
  duesIn: (from: IsoDate, to: IsoDate) => Due[],
  categories: Category[],
): ProposedEdit[] => {
  const rows = booked(transactions, today);
  const dues = new Map<string, Due[]>();
  for (const due of duesIn(rows[0]?.date ?? today, today)) {
    const own = dues.get(due.entryId);
    if (own) own.push(due);
    else dues.set(due.entryId, [due]);
  }
  const dateOf = new Map(rows.map((t) => [t.id, t.date]));
  const renamed = offerable(rows, today, entries, categories);
  return current(entries, today).flatMap((entry): ProposedEdit[] => {
    const named = renamed(entry);
    if (named) return [{ entryId: entry.id, reason: "payee", payee: named.merchant }];
    const own = dues.get(entry.id) ?? [];
    const changes = [priceChange(entry, own, dateOf, today), ended(entry, own)];
    const change = changes.find((edit) => edit !== null && !turnedDown(entry, edit));
    return change ? [change] : [];
  });
};

export const proposeEdits = (
  entries: ScheduleEntry[],
  transactions: Transaction[],
  today: IsoDate,
  categories: Category[] = [],
): ProposedEdit[] => {
  const dues = settler(entries, transactions, today);
  return editsFrom(entries, transactions, today, dues, categories);
};
