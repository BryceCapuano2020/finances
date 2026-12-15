import type { Account, DatedBalance, IsoDate } from "@finances/core";
import { daysBetween } from "@finances/core";
import { shortDate } from "./dates.ts";
import { isStale } from "./networth.ts";

const MINUTE_MS = 60_000;
const HOUR_MS = 60 * MINUTE_MS;

export interface DataAge {
  figure: string;
  live: boolean;
  stale: boolean;
}

export const dataAge = (account: Account, nowMs: number, today: IsoDate): DataAge => {
  const live = account.source === "plaid";
  const stale = isStale(account, today);
  const date = account.updatedAt.slice(0, 10);
  const elapsed = Math.max(0, nowMs - Date.parse(account.updatedAt));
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

export const balanceSeries = (rows: DatedBalance[], account: Account): number[] => {
  const own = rows
    .filter((r) => r.accountId === account.id)
    .sort((a, b) => a.date.localeCompare(b.date))
    .map((r) => r.balanceCents);
  return own.length === 0 ? [] : [...own, account.balanceCents];
};
