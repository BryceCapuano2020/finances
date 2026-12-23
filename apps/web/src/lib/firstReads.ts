import { historyStart, type IsoDate, todayIso } from "@finances/core";
import type { Transaction } from "./merchant.ts";
import { netWorthByAccountPath } from "./netWorthQuery.ts";

export const PAGE_SIZE = 500;
const ALL_HISTORY_FROM = "2000-01-01";

export const transactionsPath = (key: string, today: IsoDate, after?: Transaction): string => {
  const p = new URLSearchParams(key);
  if (!p.has("from")) p.set("from", ALL_HISTORY_FROM);
  if (!p.has("to")) p.set("to", today);
  p.set("limit", String(PAGE_SIZE));
  if (after) p.set("before", `${after.date}|${after.id}`);
  return `/api/transactions?${p}`;
};

export const firstReads = (now: Date, timeZone: string, backfill: boolean) => {
  const today = todayIso(now, timeZone);
  const historyFrom = historyStart(today);
  return {
    today,
    historyFrom,
    snapshot: `/api/snapshot?from=${historyFrom}&to=${today}`,
    insights: "/api/insights",
    syncs: "/api/sync-status",
    netWorth: netWorthByAccountPath(ALL_HISTORY_FROM, today, backfill),
    banks: "/api/plaid/items",
  };
};
