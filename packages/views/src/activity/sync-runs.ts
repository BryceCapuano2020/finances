import {
  type ChangeBatch,
  runCounts,
  runKeys,
  type SyncCounts,
  WHOLE_RECORD,
} from "@finances/core";
import { timeLabel } from "./log.ts";

export interface SyncRunView {
  id: string;
  key: string;
  itemId: string | null;
  bank: string;
  at: string;
  counts: SyncCounts;
  total: number;
  linked: number | null;
  undone: boolean;
  undoneTime: string | null;
}

const FALLBACK_BANK = "Bank feed";

const accountsMade = (batches: ChangeBatch[]): number =>
  new Set(
    batches
      .flatMap((b) => b.rows)
      .filter(
        (r) =>
          r.entity === "account" &&
          r.field === WHOLE_RECORD &&
          r.before === null &&
          "institution" in Object(r.after),
      )
      .map((r) => r.entityId),
  ).size;

export const runView = (
  sessionId: string,
  batches: ChangeBatch[],
  all: ChangeBatch[],
  bankOf: (itemId: string) => string | undefined,
): SyncRunView => {
  const first = batches[0];
  const itemId = first?.connectionId ?? null;
  const counts = runCounts(batches);
  const undoneBy = batches.find((b) => b.undoneBy !== undefined)?.undoneBy;
  const undoer = all.find((b) => b.id === undoneBy);
  return {
    id: sessionId,
    key: first ? runKeys(all)(first) : sessionId,
    itemId,
    bank: (itemId ? bankOf(itemId) : undefined) ?? first?.summary ?? FALLBACK_BANK,
    at: batches.reduce((latest, b) => (b.at > latest ? b.at : latest), first?.at ?? ""),
    counts,
    total: counts.added + counts.updated + counts.removed,
    linked: sessionId.startsWith("link:") ? accountsMade(batches) : null,
    undone: undoneBy !== undefined,
    undoneTime: undoer ? timeLabel(undoer.at) : null,
  };
};

const accounts = (n: number): string => `${n} ${n === 1 ? "account" : "accounts"}`;

export const runWords = ({ bank, linked, total }: SyncRunView) => {
  if (linked === null)
    return {
      title: bank,
      note: total ? null : "No new transactions",
      total: `${total} ${total === 1 ? "row" : "rows"}`,
      undo: "Undo sync",
      spoken: `Undo sync for ${bank}`,
      done: `Undid sync for ${bank}`,
      ask: `Pauses ${bank} until you resume it`,
    };
  return {
    title: `Linked ${bank}`,
    note: total || !linked ? null : accounts(linked),
    total: total ? `${total} ${total === 1 ? "row" : "rows"}` : null,
    undo: "Undo",
    spoken: `Undo linking ${bank}`,
    done: `Undid linking ${bank}`,
    ask: `Removes accounts from ${bank}`,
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
  return new Set([...newest.values()].map((r) => r.key));
};

/** The batch to undo first: the newest change to the same rows by the bank's newest run. */
export const runBatchOnRow = (
  run: SyncRunView,
  own: ChangeBatch[],
  all: ChangeBatch[],
  runs: Map<string, SyncRunView>,
  newest: Set<string>,
): ChangeBatch | undefined => {
  const keyOf = runKeys(all);
  const rows = new Set(own.flatMap((b) => b.rows.map((r) => `${r.entity}:${r.entityId}`)));
  return all.find((b) => {
    const other = runs.get(keyOf(b));
    return (
      other !== undefined &&
      newest.has(other.key) &&
      bankKey(other) === bankKey(run) &&
      b.rows.some((r) => rows.has(`${r.entity}:${r.entityId}`))
    );
  });
};
