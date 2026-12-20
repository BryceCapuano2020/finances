import type { Account, DatedBalance, IsoDate } from "@finances/core";
import { daysBetween, staleAccounts } from "@finances/core";
import { shortDate } from "./dates.ts";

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
  const figure = !live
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

export const balanceSeries = (
  rows: DatedBalance[],
  account: Account,
  linkedOn?: IsoDate,
): number[] => {
  const own = afterPadding(
    rows.filter((r) => r.accountId === account.id).sort((a, b) => a.date.localeCompare(b.date)),
    linkedOn,
  );
  return own.length < MIN_REAL_POINTS
    ? []
    : [...own.map((r) => r.balanceCents), account.balanceCents];
};
