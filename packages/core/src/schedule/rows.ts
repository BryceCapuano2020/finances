import { cleanMerchant } from "../categorize/clean-merchant.ts";
import { addDays, daysBetween } from "../dates.ts";
import type { Cents, IsoDate, Transaction } from "../domain.ts";
import { cycleDays } from "./cadence.ts";
import { byName } from "./lookup.ts";
import { statusesFrom } from "./overview.ts";
import { knownPayees, namesOf } from "./payee.ts";
import { payingRows, payingSettler } from "./settle.ts";
import type { Due, ProposedEdit, ScheduleEntry } from "./types.ts";

const QUIET_CYCLES = 1.5;
const RANGE_DAYS = 365;
const MOST_AT_ONCE = 100;

export interface ScheduleRow {
  entry: ScheduleEntry;
  title: string;
  logoUrl: string | null;
  nextDue: IsoDate | null;
  status: Due["status"] | "ended" | null;
  range: { lowCents: Cents; highCents: Cents } | null;
  problem: { type: "quiet" | "once"; date: IsoDate } | null;
  edits: ProposedEdit[];
}

export interface ScheduleRows {
  paychecks: ScheduleRow[];
  bills: ScheduleRow[];
  subscriptions: ScheduleRow[];
  confirmIds: string[];
}

const problemOf = (
  entry: ScheduleEntry,
  charges: Transaction[],
  waiting: Transaction[],
  today: IsoDate,
): ScheduleRow["problem"] => {
  const last = charges.at(-1);
  if (!last) return null;
  if (entry.state === "suggested" && entry.strength === "weak" && charges.length === 1)
    return { type: "once", date: last.date };
  const quiet =
    daysBetween(waiting.at(-1)?.date ?? last.date, today) > cycleDays(entry.cadence) * QUIET_CYCLES;
  return quiet ? { type: "quiet", date: last.date } : null;
};

const rangeOf = (
  entry: ScheduleEntry,
  charges: Transaction[],
  today: IsoDate,
): ScheduleRow["range"] => {
  if (!entry.amountVaries) return null;
  const from = addDays(today, -RANGE_DAYS);
  const sizes = charges.filter((t) => t.date >= from).map((t) => Math.abs(t.amountCents));
  const lowCents = Math.min(...sizes);
  const highCents = Math.max(...sizes);
  return highCents > lowCents ? { lowCents, highCents } : null;
};

const rank = (row: ScheduleRow) => {
  if (row.status === "ended") return 2;
  return row.entry.state === "suggested" ? 0 : 1;
};

const byPlace = (a: ScheduleRow, b: ScheduleRow) =>
  rank(a) - rank(b) ||
  (a.nextDue ?? "9").localeCompare(b.nextDue ?? "9") ||
  a.title.localeCompare(b.title) ||
  a.entry.id.localeCompare(b.entry.id);

export const scheduleRows = (
  entries: ScheduleEntry[],
  transactions: Transaction[],
  edits: ProposedEdit[],
  today: IsoDate,
  duesIn = payingSettler(entries, transactions, today),
): ScheduleRows => {
  const listed = entries.filter((e) => e.state !== "dismissed");
  const statuses = statusesFrom(listed, duesIn, today);
  const named = byName(
    transactions
      .filter((t) => !t.pending && t.amountCents !== 0 && t.date <= today)
      .sort((a, b) => a.date.localeCompare(b.date)),
    namesOf,
  );
  const pending = byName(
    payingRows(transactions, today).filter((t) => t.pending),
    namesOf,
  );
  const rows = listed.map((entry): ScheduleRow => {
    const charges = named(knownPayees(entry.payees)).filter(
      (t) => Math.sign(t.amountCents) === Math.sign(entry.amountCents),
    );
    const waiting = pending(knownPayees(entry.payees)).filter((t) => t.amountCents < 0);
    const ended = entry.endsOn !== null && entry.endsOn <= today;
    const own = edits.filter((e) => e.entryId === entry.id);
    const offered = own.some((e) => e.reason !== "amount");
    const problem = ended || offered ? null : problemOf(entry, charges, waiting, today);
    const at = statuses.get(entry.id);
    return {
      entry,
      title: entry.state === "suggested" ? cleanMerchant(entry.name) : entry.name,
      logoUrl: charges.findLast((t) => t.logoUrl)?.logoUrl ?? null,
      nextDue: ended || problem ? null : (at?.nextDue ?? null),
      status: ended ? "ended" : (at?.status ?? null),
      range: rangeOf(entry, charges, today),
      problem,
      edits: own,
    };
  });
  const group = (kind: ScheduleEntry["kind"]) =>
    rows.filter((r) => r.entry.kind === kind).sort(byPlace);
  const paychecks = group("paycheck");
  const bills = group("bill");
  const subscriptions = group("subscription");
  const confirmIds = [...paychecks, ...bills, ...subscriptions]
    .filter((r) => rank(r) === 0 && r.entry.strength === "strong")
    .filter((r) => r.entry.cadence.every !== "unknown")
    .slice(0, MOST_AT_ONCE)
    .map((r) => r.entry.id);
  return { paychecks, bills, subscriptions, confirmIds };
};
