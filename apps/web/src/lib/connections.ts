import { agoLabel, shortDate } from "./dates.ts";

const WRITE_SCOPE = "ledger:write";
const MAX_DAILY_ROW_CAP = 100_000;
const SAME_DAY_MS = 24 * 60 * 60_000;

export interface AgentConnection {
  id: string;
  client_id: string;
  client_name: string;
  scopes: string[];
  daily_row_cap: number;
  rows_today: number;
  created_at: string;
  last_used_at: string | null;
}

export interface ConsentRequest {
  id: string;
  client_name: string;
  redirect_uri: string;
  write_requested: boolean;
}

export const canWrite = (c: AgentConnection): boolean => c.scopes.includes(WRITE_SCOPE);

export const usedPercent = (rows: number, cap: number): number =>
  cap <= 0 ? 100 : Math.min(100, Math.round((rows / cap) * 100));

export const lastUsedLabel = (iso: string | null, nowMs: number): string => {
  if (!iso) return "Never";
  return nowMs - Date.parse(iso) < SAME_DAY_MS ? agoLabel(iso, nowMs) : shortDate(iso.slice(0, 10));
};

export const connectedLabel = (iso: string): string => shortDate(iso.slice(0, 10));

export const capText = (cap: number): string => String(cap).replace(/\B(?=(\d{3})+(?!\d))/g, ",");

export const parseCap = (text: string): number | null => {
  const digits = text.replace(/[,\s]/g, "");
  if (!/^\d+$/.test(digits)) return null;
  const cap = Number(digits);
  return cap <= MAX_DAILY_ROW_CAP ? cap : null;
};

export const activityHref = (id: string): string => `#/settings/activity?connection=${id}`;

export const connectRequestId = (pathname: string): string | null =>
  /^\/connect\/([^/]+)\/?$/.exec(pathname)?.[1] ?? null;
