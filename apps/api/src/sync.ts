import {
  addDays,
  addMonths,
  bigRefunds,
  categorize,
  detectRecurring,
  findTransferPairs,
  type IsoDate,
  type LedgerStore,
  monthOf,
  runDetectors,
  type Snapshot,
  type Source,
  suggestPaybacks,
  type Transaction,
  toRecurringStream,
} from "@finances/core";

export const SYNC_LOOKBACK_DAYS = 45;
export const INSIGHT_WINDOW_DAYS = 730;

const withTransactions = (snapshot: Snapshot, changed: Transaction[]): Snapshot => {
  const byId = new Map(changed.map((t) => [t.id, t]));
  return { ...snapshot, transactions: snapshot.transactions.map((t) => byId.get(t.id) ?? t) };
};

const toReview = (snapshot: Snapshot, today: IsoDate): Transaction[] => {
  const month = monthOf(today);
  const ids = new Set([
    ...bigRefunds(snapshot, addMonths(month, -1)),
    ...bigRefunds(snapshot, month),
  ]);
  return snapshot.transactions
    .filter((t) => ids.has(t.id) && t.reviewed)
    .map((t) => ({ ...t, reviewed: false }));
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
  const recategorized = recategorize(snapshot);
  const reviewBack = toReview(withTransactions(snapshot, recategorized), today);
  const changed = [...new Map([...recategorized, ...reviewBack].map((t) => [t.id, t])).values()];
  if (changed.length > 0) await store.upsertTransactions(changed);
  const current = withTransactions(snapshot, changed);
  const marks = await store.recurringMarks();
  await store.replaceRecurring(
    "detected",
    detectRecurring(current, today, marks).map(toRecurringStream),
  );
  const transferPairs = findTransferPairs(current);
  await store.replaceAutoTransferPairs(transferPairs.filter((p) => !p.confirmed));
  await store.replacePaybackSuggestions(suggestPaybacks({ ...current, transferPairs }));
  await store.saveInsights(runDetectors({ ...current, transferPairs }));
};
