import { type ChangeBatch, type ChangeRow, type SyncCounts, WHOLE_RECORD } from "@finances/core";
import { isRunBatch, timeLabel } from "./activity.ts";

export interface SyncRunView {
  id: string;
  itemId: string | null;
  bank: string;
  at: string;
  counts: SyncCounts;
  total: number;
  undone: boolean;
  undoneTime: string | null;
}

const FALLBACK_BANK = "Bank feed";

export const isRunUndo = (batch: ChangeBatch, all: ChangeBatch[]): boolean => {
  if (!batch.undoes) return false;
  const target = all.find((b) => b.id === batch.undoes);
  return target !== undefined && isRunBatch(target);
};

const rowCounts = (rows: ChangeRow[]): SyncCounts => {
  const transactions = rows.filter((r) => r.entity === "transaction");
  const created = new Set<string>();
  const counts = { added: 0, updated: 0, removed: 0 };
  for (const r of transactions) {
    if (r.field !== WHOLE_RECORD) continue;
    if (r.before === null) {
      counts.added += 1;
      created.add(r.entityId);
    } else if (r.after === null) counts.removed += 1;
  }
  const touched = new Set(
    transactions
      .filter((r) => r.field !== WHOLE_RECORD && !created.has(r.entityId))
      .map((r) => r.entityId),
  );
  return { ...counts, updated: touched.size };
};

const addCounts = (a: SyncCounts, b: SyncCounts): SyncCounts => ({
  added: a.added + b.added,
  updated: a.updated + b.updated,
  removed: a.removed + b.removed,
});

export const runCounts = (batches: ChangeBatch[]): SyncCounts =>
  batches.reduce<SyncCounts>((sum, b) => addCounts(sum, b.counts ?? rowCounts(b.rows)), {
    added: 0,
    updated: 0,
    removed: 0,
  });

export const runView = (
  sessionId: string,
  batches: ChangeBatch[],
  all: ChangeBatch[],
  bankOf: (itemId: string) => string | undefined,
): SyncRunView => {
  const first = batches[0];
  const itemId = first?.connectionId ?? null;
  const counts = runCounts(batches);
  const undoer = all.find((b) => b.id === first?.undoneBy);
  return {
    id: sessionId,
    itemId,
    bank: (itemId ? bankOf(itemId) : undefined) ?? first?.summary ?? FALLBACK_BANK,
    at: batches.reduce((latest, b) => (b.at > latest ? b.at : latest), first?.at ?? ""),
    counts,
    total: counts.added + counts.updated + counts.removed,
    undone: batches.length > 0 && batches.every((b) => b.undoneBy !== undefined),
    undoneTime: undoer ? timeLabel(undoer.at) : null,
  };
};

const bankKey = (run: SyncRunView): string => run.itemId ?? run.bank;

export const newestRunIds = (runs: SyncRunView[]): Set<string> => {
  const newest = new Map<string, SyncRunView>();
  for (const run of runs) {
    if (run.undone) continue;
    const best = newest.get(bankKey(run));
    if (!best || run.at > best.at) newest.set(bankKey(run), run);
  }
  return new Set([...newest.values()].map((r) => r.id));
};
