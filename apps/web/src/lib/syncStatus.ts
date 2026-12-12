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

export const latestSyncFailed = (status: SyncStatus): boolean => latestSync(status)?.ok === false;
