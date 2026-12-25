import { agoLabel, localDay, shortDate } from "../dates.ts";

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

export const canWrite = (c: AgentConnection): boolean => c.scopes.includes(WRITE_SCOPE);

export const lastUsedLabel = (iso: string | null, nowMs: number): string => {
  if (!iso) return "Never";
  return nowMs - Date.parse(iso) < SAME_DAY_MS ? agoLabel(iso, nowMs) : shortDate(localDay(iso));
};

export const connectedLabel = (iso: string): string => shortDate(localDay(iso));

export interface EarlierConnections {
  ids: string[];
  since: string;
  write: boolean;
}

export const endEarlierTitle = ({ ids }: EarlierConnections): string =>
  ids.length === 1 ? "End earlier connection" : `End ${ids.length} earlier connections`;

export const earlierSummary = ({ since, write }: EarlierConnections): string =>
  `Since ${connectedLabel(since)}, ${write ? "can write" : "read only"}`;

export const capText = (cap: number): string => String(cap).replace(/\B(?=(\d{3})+(?!\d))/g, ",");

export const parseCap = (text: string): number | null => {
  const digits = text.replace(/[,\s]/g, "");
  if (!/^\d+$/.test(digits)) return null;
  const cap = Number(digits);
  return cap <= MAX_DAILY_ROW_CAP ? cap : null;
};

export const capProblem = (text: string): string | null => {
  const digits = text.replace(/[,\s]/g, "");
  if (digits === "") return "Enter a number";
  if (/^-\d+$/.test(digits)) return "0 or more";
  if (!/^\d+$/.test(digits)) return "Whole number";
  return Number(digits) > MAX_DAILY_ROW_CAP ? `Max ${capText(MAX_DAILY_ROW_CAP)}` : null;
};
