import { type SyncStatus, sourceStatus } from "./syncStatus.ts";

export interface PlaidItem {
  itemId: string;
  institutionName: string;
  error: string | null;
  createdAt: string;
}

const ERROR_LABELS: Record<string, string> = {
  ITEM_LOGIN_REQUIRED: "Reconnect needed",
  INSTITUTION_DOWN: "Bank down",
};

export const itemState = (item: PlaidItem): { label: string; tone: "pos" | "neg" } =>
  item.error
    ? { label: ERROR_LABELS[item.error] ?? "Error", tone: "neg" }
    : { label: "Healthy", tone: "pos" };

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

export const bankState = (
  item: PlaidItem,
  plaidSync: SyncStatus["plaid"],
  stale: ReadonlySet<string>,
): { label: string; tone: "pos" | "neg" | "caution" } => {
  const base = itemState(item);
  if (item.error) return base;
  if (plaidSync && !plaidSync.ok) return { label: "Failed", tone: "neg" };
  if (stale.has(item.institutionName)) return { label: "Stale", tone: "caution" };
  return base;
};

export const attentionCount = (
  items: PlaidItem[],
  syncs: SyncStatus,
  stale: ReadonlySet<string>,
): number =>
  items.filter((i) => bankState(i, syncs.plaid, stale).tone !== "pos").length +
  (["snaptrade"] as const).filter((n) => sourceStatus(n, syncs[n], 1, false).tone === "neg").length;
