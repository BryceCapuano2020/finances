import type { SourceName, SyncResult } from "@finances/core";

export type SyncStatus = Partial<
  Record<Extract<SourceName, "plaid" | "monarch" | "snaptrade">, SyncResult | null>
>;

export const latestSyncAt = (status: SyncStatus): string | null =>
  Object.values(status)
    .flatMap((s) => (s ? [s.finishedAt] : []))
    .sort()
    .at(-1) ?? null;
