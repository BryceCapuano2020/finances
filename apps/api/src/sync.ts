import {
  addDays,
  addMonths,
  bigRefunds,
  categorize,
  detectRecurring,
  findTransferPairs,
  type IsoDate,
  monthOf,
  runDetectors,
  type Snapshot,
  type Source,
  scheduleRefresh,
  type Transaction,
  toRecurringStream,
} from "@finances/core";
import type { SyncStore } from "./db/ledger-sync-state.ts";

export const SKIPPED = "skipped:";
const SYNC_LOOKBACK_DAYS = 45;
const INSIGHT_WINDOW_DAYS = 730;

const withTransactions = (snapshot: Snapshot, changed: Transaction[]): Snapshot => {
  const byId = new Map(changed.map((t) => [t.id, t]));
  return { ...snapshot, transactions: snapshot.transactions.map((t) => byId.get(t.id) ?? t) };
};

const toReview = (snapshot: Snapshot, today: IsoDate): string[] => {
  const month = monthOf(today);
  const ids = new Set([
    ...bigRefunds(snapshot, addMonths(month, -1)),
    ...bigRefunds(snapshot, month),
  ]);
  return snapshot.transactions.filter((t) => ids.has(t.id) && t.reviewed).map((t) => t.id);
};

export const runSync = async (
  store: SyncStore,
  sources: Source[],
  today: IsoDate,
  now: () => string = () => new Date().toISOString(),
  recategorize: (snapshot: Snapshot) => Transaction[] = categorize,
) => {
  await store.scheduleEntries();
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
    if (!result.error?.startsWith(SKIPPED))
      await store.recordSync({ ...result, startedAt, finishedAt: now() });
  }
  const snapshot = await store.snapshot(addDays(today, -INSIGHT_WINDOW_DAYS), today);
  await store.recordBalances(
    snapshot.accounts
      .filter((a) => !a.closedOn)
      .map((a) => ({ accountId: a.id, date: today, balanceCents: a.balanceCents })),
  );
  const recategorized = recategorize(snapshot);
  const categorized = withTransactions(snapshot, recategorized);
  const reviewBack = toReview(categorized, today);
  await store.recategorize(recategorized);
  await store.reopenReview(reviewBack);
  const reopened = new Set(reviewBack);
  const current = {
    ...categorized,
    transactions: categorized.transactions.map((t) =>
      reopened.has(t.id) ? { ...t, reviewed: false } : t,
    ),
  };
  const marks = await store.recurringMarks();
  await store.replaceRecurring(
    "detected",
    detectRecurring(current, today, marks).map(toRecurringStream),
  );
  const transferPairs = findTransferPairs(current);
  await store.replaceAutoTransferPairs(transferPairs.filter((p) => !p.confirmed));
  await store.saveInsights(runDetectors({ ...current, transferPairs }));
  for (let tries = 0; tries < 2; tries++) {
    const entries = await store.scheduleEntries();
    const refresh = scheduleRefresh({ ...current, transferPairs }, entries, today);
    if (await store.refreshSchedule(refresh, entries)) break;
  }
};
