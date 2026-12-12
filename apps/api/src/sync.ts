import {
  addDays,
  categorize,
  findTransferPairs,
  type IsoDate,
  type LedgerStore,
  runDetectors,
  type Snapshot,
  type Source,
  suggestPaybacks,
  type Transaction,
} from "@finances/core";

export const SYNC_LOOKBACK_DAYS = 45;
export const INSIGHT_WINDOW_DAYS = 730;

const withTransactions = (snapshot: Snapshot, changed: Transaction[]): Snapshot => {
  const byId = new Map(changed.map((t) => [t.id, t]));
  return { ...snapshot, transactions: snapshot.transactions.map((t) => byId.get(t.id) ?? t) };
};

export const runSync = async (
  store: LedgerStore,
  sources: Source[],
  today: IsoDate,
  now: () => string = () => new Date().toISOString(),
  recategorize: (snapshot: Snapshot) => Transaction[] = categorize,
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
  await store.recordBalances(
    snapshot.accounts
      .filter((a) => !a.closedOn)
      .map((a) => ({ accountId: a.id, date: today, balanceCents: a.balanceCents })),
  );
  const changed = recategorize(snapshot);
  if (changed.length > 0) await store.upsertTransactions(changed);
  const current = withTransactions(snapshot, changed);
  const transferPairs = findTransferPairs(current);
  await store.replaceAutoTransferPairs(transferPairs.filter((p) => !p.confirmed));
  await store.replacePaybackSuggestions(suggestPaybacks({ ...current, transferPairs }));
  await store.saveInsights(runDetectors({ ...current, transferPairs }));
};
