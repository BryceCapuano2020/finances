import { type ChangeBatch, runCounts, type SyncCounts } from "@finances/core";
import { timeLabel } from "./activity.ts";

export interface Blocker {
  type: "transaction" | "account" | "rule" | "filter" | "bill";
  id?: string;
  name: string;
  date: string;
}

export interface RunRefusal {
  edits: number;
  droppable: boolean;
  blockers?: Blocker[];
  more?: number;
}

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
    itemId,
    bank: (itemId ? bankOf(itemId) : undefined) ?? first?.summary ?? FALLBACK_BANK,
    at: batches.reduce((latest, b) => (b.at > latest ? b.at : latest), first?.at ?? ""),
    counts,
    total: counts.added + counts.updated + counts.removed,
    undone: undoneBy !== undefined,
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
