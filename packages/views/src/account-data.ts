import type { Account, DatedBalance, IsoDate } from "@finances/core";
import { addDays, daysBetween, staleAccounts } from "@finances/core";
import { shortDate } from "./dates.ts";

export const SPARK_DAYS = 90;

const MINUTE_MS = 60_000;
const HOUR_MS = 60 * MINUTE_MS;

export interface DataAge {
  figure: string;
  live: boolean;
  stale: boolean;
}

export const dataAge = (
  account: Account,
  nowMs: number,
  today: IsoDate,
  checkedAt: string = account.updatedAt,
  signInNeeded = false,
): DataAge => {
  const live = account.source === "plaid";
  const stale =
    staleAccounts(
      [account],
      today,
      () => checkedAt,
      () => signInNeeded,
    ).length > 0;
  const date = checkedAt.slice(0, 10);
  const elapsed = Math.max(0, nowMs - Date.parse(checkedAt));
  const days = daysBetween(date, today);
  // A day, not a moment: the bank's last listing has no time of day to count hours from.
  const figure =
    !live || account.bankLastReportedOn
      ? shortDate(date)
      : elapsed < HOUR_MS
        ? `${Math.max(1, Math.round(elapsed / MINUTE_MS))}m`
        : elapsed < 24 * HOUR_MS
          ? `${Math.round(elapsed / HOUR_MS)}h`
          : days === 1
            ? "Yesterday"
            : shortDate(date);
  return { figure, live, stale };
};

const MIN_REAL_POINTS = 3;

const afterPadding = (own: DatedBalance[], linkedOn: IsoDate | undefined): DatedBalance[] => {
  if (!linkedOn) return own;
  const before = own.filter((r) => r.date < linkedOn);
  const flat = before.every((r) => r.balanceCents === before[0]?.balanceCents);
  return flat ? own.filter((r) => r.date >= linkedOn) : own;
};

export interface SparkDays {
  from: IsoDate;
  to: IsoDate;
  /** The day the current balance was read. */
  checkedOn: IsoDate;
}

const perDay = (own: DatedBalance[], cents: number, days: SparkDays): (number | null)[] => {
  const known = new Map(own.map((r) => [r.date, r.balanceCents]));
  known.set(days.checkedOn, cents);
  return Array.from(
    { length: daysBetween(days.from, days.to) + 1 },
    (_, i) => known.get(addDays(days.from, i)) ?? null,
  );
};

/** With days, one slot per day and null where no balance is known. */
export const balanceSeries = (
  rows: DatedBalance[],
  account: Account,
  linkedOn?: IsoDate,
  days?: SparkDays,
): (number | null)[] => {
  const own = afterPadding(
    rows.filter((r) => r.accountId === account.id).sort((a, b) => a.date.localeCompare(b.date)),
    linkedOn,
  );
  if (own.length < MIN_REAL_POINTS) return [];
  return days
    ? perDay(own, account.balanceCents, account.rest ? { ...days, checkedOn: days.to } : days)
    : [...own.map((r) => r.balanceCents), account.balanceCents];
};

const key = (name: string): string => name.trim().toLowerCase();

export const logoFor = (logos: Record<string, string>, institution: string): string | undefined => {
  const wanted = key(institution);
  const names = Object.keys(logos);
  const match =
    names.find((n) => key(n) === wanted) ??
    names.find((n) => wanted.startsWith(`${key(n)} `) || key(n).startsWith(`${wanted} `));
  return match === undefined ? undefined : logos[match];
};
