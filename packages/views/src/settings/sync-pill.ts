import {
  type Account,
  accountCheckAt,
  banksToReconnect,
  type IsoDate,
  itemFor,
  latestCheckAt,
  needsSignIn,
  type SyncResult,
  staleAccounts,
} from "@finances/core";
import type { PlaidItem } from "../connections/item.ts";

export type Syncs = Partial<Record<"plaid" | "monarch", SyncResult | null>>;

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const STALE_HOURS = 18;

export const syncPill = (
  finishedAt: string | null,
  nowMs: number,
): { label: string; stale: boolean } => {
  if (!finishedAt) return { label: "never", stale: true };
  const age = Math.max(0, nowMs - Date.parse(finishedAt));
  const stale = age > STALE_HOURS * HOUR;
  if (age < MINUTE) return { label: "now", stale };
  if (age < HOUR) return { label: `${Math.floor(age / MINUTE)}m`, stale };
  if (age < 24 * HOUR) return { label: `${Math.floor(age / HOUR)}h`, stale };
  return { label: `${Math.floor(age / (24 * HOUR))}d`, stale };
};

export const syncAge = (finishedAt: string, nowMs: number): string =>
  syncPill(finishedAt, nowMs).label;

export interface PillView {
  text: string;
  aria: string;
  alert: boolean;
}

const staleNote = (count: number): string =>
  count === 0 ? "" : `, ${count} ${count === 1 ? "account" : "accounts"} stale`;

export const pillView = (
  syncs: Syncs,
  items: PlaidItem[],
  nowMs: number,
  accounts: Account[],
  today: IsoDate,
): PillView => {
  if (items.length === 0) return { text: "none", aria: "No linked sources", alert: false };
  const staleCount = staleAccounts(
    accounts.filter((a) => itemFor(a, items)),
    today,
    (a) => accountCheckAt(a, items),
    (a) => needsSignIn(a, items),
  ).length;
  const note = staleNote(staleCount);
  if (syncs.plaid?.ok === false)
    return { text: "failed", aria: `Last sync failed${note}`, alert: true };
  const { label, stale } = syncPill(latestCheckAt(items), nowMs);
  const reconnect = banksToReconnect(items).length > 0;
  const base = label === "never" ? "Never synced" : `Last sync ${label}`;
  return {
    text: label,
    aria: `${base}${reconnect ? ", reconnect needed" : ""}${note}`,
    alert: stale || reconnect || staleCount > 0,
  };
};
