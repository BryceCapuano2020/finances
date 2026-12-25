import { shortDate } from "../dates.ts";

type ItemStatus = "preview" | "linking" | "live" | "paused";

export interface PlaidItem {
  itemId: string;
  institutionName: string;
  error: string | null;
  createdAt: string;
  status: ItemStatus;
  consentExpiresAt: string | null;
  lastSyncedAt: string | null;
  syncRequested: boolean;
  historyReady: boolean;
  newAccounts: boolean;
  waiting?: boolean;
  awaiting?: string[];
  matching?: boolean;
  historyPercent?: number;
}

export type ItemKind =
  | "synced"
  | "gathering"
  | "ready"
  | "linking"
  | "signin"
  | "expires"
  | "down"
  | "paused"
  | "revoked";

type ItemTone = "pos" | "accent" | "caution" | "neg" | "neutral";

export interface ItemView {
  kind: ItemKind;
  label: string;
  tone: ItemTone;
  metaLabel: string;
  meta: string;
  percent: number | null;
}

const REVOKED = new Set(["USER_PERMISSION_REVOKED", "USER_ACCOUNT_REVOKED"]);
const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

const clock = (d: Date): string => {
  const hour = d.getHours() % 12 || 12;
  return `${hour}:${String(d.getMinutes()).padStart(2, "0")} ${d.getHours() < 12 ? "AM" : "PM"}`;
};

const plural = (n: number, unit: string): string => `${n} ${unit}${n === 1 ? "" : "s"} ago`;

const startOfDay = (ms: number): number => new Date(ms).setHours(0, 0, 0, 0);

export const syncedAgo = (iso: string | null, nowMs: number): string => {
  if (!iso) return "Never";
  const then = Date.parse(iso);
  const age = Math.max(0, nowMs - then);
  if (age < MINUTE) return "Just now";
  if (age < HOUR) return plural(Math.floor(age / MINUTE), "minute");
  if (age < DAY && startOfDay(then) === startOfDay(nowMs))
    return plural(Math.floor(age / HOUR), "hour");
  if (startOfDay(nowMs) - startOfDay(then) === DAY) return `Yesterday, ${clock(new Date(then))}`;
  return plural(Math.floor(age / DAY), "day");
};

const kindOf = (item: PlaidItem, nowMs: number): ItemKind => {
  if (item.error && REVOKED.has(item.error)) return "revoked";
  if (item.status === "paused") return "paused";
  if (item.status === "preview") return item.historyReady ? "ready" : "gathering";
  if (item.status === "linking") return "linking";
  if (item.error === "INSTITUTION_DOWN") return "down";
  if (item.error) return "signin";
  if (item.consentExpiresAt && Date.parse(item.consentExpiresAt) > nowMs) return "expires";
  return "synced";
};

const LABELS: Record<ItemKind, { label: string; tone: ItemTone }> = {
  synced: { label: "Synced", tone: "pos" },
  gathering: { label: "Loading history", tone: "accent" },
  ready: { label: "Needs review", tone: "accent" },
  linking: { label: "Linking", tone: "accent" },
  signin: { label: "Sign in needed", tone: "caution" },
  expires: { label: "Expires", tone: "caution" },
  down: { label: "Bank down", tone: "neg" },
  paused: { label: "Paused", tone: "neutral" },
  revoked: { label: "Revoked", tone: "neutral" },
};

export const itemView = (item: PlaidItem, nowMs: number): ItemView => {
  const kind = kindOf(item, nowMs);
  const { label, tone } = LABELS[kind];
  const synced = { metaLabel: "Last synced", meta: syncedAgo(item.lastSyncedAt, nowMs) };
  const history =
    kind === "gathering" || kind === "ready" || kind === "linking"
      ? {
          metaLabel: "History",
          meta:
            kind === "ready"
              ? "Loaded"
              : kind === "linking"
                ? "Moving"
                : item.historyPercent === undefined
                  ? "Gathering"
                  : `${item.historyPercent}%`,
        }
      : synced;
  return {
    kind,
    label:
      kind === "expires"
        ? `Expires ${shortDate((item.consentExpiresAt ?? "").slice(0, 10))}`
        : label,
    tone,
    ...history,
    percent: kind === "gathering" ? (item.historyPercent ?? null) : null,
  };
};

export const needsAttention = (item: PlaidItem, nowMs: number): boolean => {
  const { tone } = itemView(item, nowMs);
  return tone === "caution" || tone === "neg";
};

export const fedLabel = (
  accounts: { name: string; closedOn?: string | undefined }[],
): { text: string; title: string } => {
  const closed = accounts.filter((a) => a.closedOn).length;
  const open = accounts.length - closed;
  const parts = [
    open > 0 ? `${open} ${open === 1 ? "account" : "accounts"}` : "",
    closed > 0 ? `${closed} closed` : "",
  ].filter(Boolean);
  return { text: parts.join(", "), title: accounts.map((a) => a.name).join(", ") };
};
