import type { SourceName, SyncResult } from "@finances/core";

export type SyncStatus = Partial<
  Record<Extract<SourceName, "plaid" | "monarch" | "snaptrade">, SyncResult | null>
>;

const latestSync = (status: SyncStatus): SyncResult | null =>
  Object.values(status)
    .flatMap((s) => (s ? [s] : []))
    .sort((a, b) => a.finishedAt.localeCompare(b.finishedAt))
    .at(-1) ?? null;

export const latestSyncAt = (status: SyncStatus): string | null =>
  latestSync(Object.fromEntries(Object.entries(status).filter(([, s]) => s?.ok)))?.finishedAt ??
  null;

export const latestSyncFailed = (status: SyncStatus): boolean =>
  latestSync({ ...status, monarch: null })?.ok === false;

export interface SourceStatus {
  label: string;
  tone: "pos" | "neg" | "muted";
}

export const sourceStatus = (
  name: string,
  sync: SyncResult | null | undefined,
  total: number,
  closedOnly: boolean,
): SourceStatus => {
  if (name === "monarch" || !sync)
    return { label: total === 0 ? "None" : "Imported", tone: "muted" };
  if (!sync.ok) return { label: "Failed", tone: "neg" };
  if (total === 0) return { label: "No accounts", tone: "muted" };
  if (closedOnly) return { label: "All closed", tone: "muted" };
  return { label: "Healthy", tone: "pos" };
};
