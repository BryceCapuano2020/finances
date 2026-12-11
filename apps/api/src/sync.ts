import { addDays, type IsoDate, type LedgerStore, runDetectors, type Source } from "@finances/core";

export const SYNC_LOOKBACK_DAYS = 45;
export const INSIGHT_WINDOW_DAYS = 400;

export const runSync = async (
  store: LedgerStore,
  sources: Source[],
  today: IsoDate,
  now: () => string = () => new Date().toISOString(),
) => {
  for (const source of sources) {
    const startedAt = now();
    const result = await source
      .sync(store, addDays(today, -SYNC_LOOKBACK_DAYS))
      .catch((e: unknown) => ({
        source: source.name,
        ok: false,
        counts: {},
        error: e instanceof Error ? e.message : String(e),
      }));
    await store.recordSync({ ...result, startedAt, finishedAt: now() });
  }
  const snapshot = await store.snapshot(addDays(today, -INSIGHT_WINDOW_DAYS), today);
  await store.saveInsights(runDetectors(snapshot));
};
