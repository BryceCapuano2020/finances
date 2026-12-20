import { daysBetween } from "../dates.ts";
import type { Cents, IsoDate, RecurringStream, Snapshot, Transaction } from "../domain.ts";
import { netTransactions } from "../flows/net.ts";
import { median } from "../insights/format.ts";
import { sourceMerchantOf } from "../merchant/source.ts";
import { cadenceOf, type DetectedCadence, nextOccurrence, periodStart } from "./cadence.ts";
import { canBeConfirmed, isBillCategory } from "./categories.ts";

export type { DetectedCadence } from "./cadence.ts";

export type StreamStatus = "paid" | "due" | "late" | "changed" | "stopped";

export interface DetectedStream {
  key: string;
  merchant: string;
  categoryId: string;
  accountId: string;
  cadence: DetectedCadence;
  typicalAmountCents: Cents;
  lastDate: IsoDate;
  nextDue: IsoDate;
  status: StreamStatus;
  daysUntilDue: number;
  confirmed: boolean;
  rejected?: true;
}

export interface StreamMarks {
  confirmed?: string[];
  rejected?: string[];
}

const MIN_OCCURRENCES = 3;
const AMOUNT_TOLERANCE_PERCENT = 10;
const GRACE_DAYS = 3;

const normalize = (text: string): string => text.trim().replace(/\s+/g, " ").toLowerCase();

export const streamKey = (merchant: string, categoryId: string | null): string =>
  `${normalize(merchant)}|${categoryId ?? ""}`;

const offBy = (cents: Cents, typical: Cents): boolean =>
  Math.abs(cents - typical) * 100 > typical * AMOUNT_TOLERANCE_PERCENT;

const missedPeriods = (nextDue: IsoDate, today: IsoDate, cadence: DetectedCadence): number => {
  let missed = 0;
  for (
    let due = nextDue;
    daysBetween(due, today) > GRACE_DAYS;
    due = nextOccurrence(due, cadence)
  ) {
    missed++;
  }
  return missed;
};

const statusOf = (
  today: IsoDate,
  cadence: DetectedCadence,
  lastDate: IsoDate,
  nextDue: IsoDate,
  changed: boolean,
): StreamStatus => {
  const paid = lastDate >= periodStart(today, cadence);
  const missed = paid ? 0 : missedPeriods(nextDue, today, cadence);
  if (missed >= 2) return "stopped";
  if (missed === 1) return "late";
  if (changed) return "changed";
  return paid ? "paid" : "due";
};

const buildStream = (
  group: Transaction[],
  categoryId: string,
  today: IsoDate,
  confirmed: boolean,
): DetectedStream | null => {
  const rows = [...group].sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
  const last = rows[rows.length - 1];
  const few = rows.length < MIN_OCCURRENCES;
  if (!last || (few && !confirmed)) return null;
  const found = rows.length > 1 ? cadenceOf(rows.map((t) => t.date)) : null;
  const cadence = few ? (found ?? "monthly") : found;
  const amounts = rows.map((t) => -t.amountCents);
  const typical = median(amounts);
  if (!cadence || amounts.slice(0, -1).some((cents) => offBy(cents, typical))) return null;
  const nextDue = nextOccurrence(last.date, cadence);
  return {
    key: streamKey(sourceMerchantOf(last), categoryId),
    merchant: last.merchant,
    categoryId,
    accountId: last.accountId,
    cadence,
    typicalAmountCents: typical,
    lastDate: last.date,
    nextDue,
    status: statusOf(today, cadence, last.date, nextDue, offBy(-last.amountCents, typical)),
    daysUntilDue: daysBetween(today, nextDue),
    confirmed,
  };
};

export const detectRecurring = (
  snapshot: Snapshot,
  today: IsoDate,
  marks: StreamMarks = {},
): DetectedStream[] => {
  const categories = new Map(snapshot.categories.map((c) => [c.id, c]));
  const confirmed = new Set(marks.confirmed ?? []);
  const rejected = new Set(marks.rejected ?? []);
  const groups = new Map<string, Transaction[]>();
  for (const t of netTransactions(snapshot)) {
    if (t.amountCents >= 0 || !t.categoryId) continue;
    const key = streamKey(sourceMerchantOf(t), t.categoryId);
    groups.set(key, [...(groups.get(key) ?? []), t]);
  }
  const streams: DetectedStream[] = [];
  for (const [key, all] of groups) {
    const posted = all.filter((t) => !t.pending);
    const group = posted.length > 0 || !confirmed.has(key) ? posted : all;
    if (group.length === 0) continue;
    const categoryId = group[0]?.categoryId ?? "";
    const category = categories.get(categoryId);
    const isConfirmed = confirmed.has(key);
    const qualifies =
      category && (isConfirmed ? canBeConfirmed(category) : isBillCategory(category));
    if (!qualifies) continue;
    const stream = buildStream(group, categoryId, today, isConfirmed);
    if (stream) streams.push(rejected.has(key) ? { ...stream, rejected: true } : stream);
  }
  return streams.sort((a, b) => a.nextDue.localeCompare(b.nextDue) || a.key.localeCompare(b.key));
};

export const chargeStreamKey = (charge: Transaction): string =>
  streamKey(sourceMerchantOf(charge), charge.categoryId);

export const chargeStream = (charge: Transaction, today: IsoDate): RecurringStream | null => {
  if (charge.amountCents >= 0 || !charge.categoryId) return null;
  const stream = buildStream([charge], charge.categoryId, today, true);
  return stream && toRecurringStream(stream);
};

export const toRecurringStream = (stream: DetectedStream): RecurringStream => ({
  id: stream.key,
  merchant: stream.merchant,
  cadence: stream.cadence,
  amountCents: -stream.typicalAmountCents,
  accountId: stream.accountId,
  categoryId: stream.categoryId,
  lastDate: stream.lastDate,
  nextDate: stream.nextDue,
});
