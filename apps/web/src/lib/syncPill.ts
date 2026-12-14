import type { PlaidItem } from "./plaid.ts";
import { latestSyncAt, latestSyncFailed, type SyncStatus } from "./syncStatus.ts";

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const STALE_HOURS = 12;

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

export const pillView = (syncs: SyncStatus, items: PlaidItem[], nowMs: number): PillView => {
  if (items.length === 0) return { text: "none", aria: "No linked sources", alert: false };
  if (latestSyncFailed(syncs)) return { text: "failed", aria: "Last sync failed", alert: true };
  const { label, stale } = syncPill(latestSyncAt(syncs), nowMs);
  const plaidStale = syncs.plaid ? syncPill(syncs.plaid.finishedAt, nowMs).stale : false;
  const reconnect = items.some((i) => i.error);
  const base = label === "never" ? "Never synced" : `Last sync ${label}`;
  return {
    text: label,
    aria: reconnect ? `${base}, reconnect needed` : base,
    alert: stale || plaidStale || reconnect,
  };
};
