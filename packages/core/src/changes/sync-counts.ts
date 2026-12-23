import { type ChangeBatch, type ChangeRow, type SyncCounts, WHOLE_RECORD } from "./types.ts";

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
