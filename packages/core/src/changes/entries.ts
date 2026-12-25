import { type ChangeGroup, groupChanges } from "./group.ts";
import type { ChangeBatch } from "./types.ts";

export type ActivityEntry =
  | { kind: "batch"; batch: ChangeBatch }
  | { kind: "group"; group: ChangeGroup }
  | { kind: "run"; sessionId: string; key: string; batches: ChangeBatch[] }
  | { kind: "session"; sessionId: string; batches: ChangeBatch[] };

const isSyncRun = (batch: ChangeBatch): boolean =>
  batch.actor.kind === "sync" && batch.sessionId !== undefined && batch.undoes === undefined;

export const runKeys = (all: ChangeBatch[]) => {
  const times = new Map(all.map((b) => [b.id, b.at]));
  const undos = new Map<string, string[]>();
  for (const { sessionId, undoneBy } of all) {
    const at = undoneBy === undefined ? undefined : times.get(undoneBy);
    if (!sessionId || at === undefined) continue;
    undos.set(sessionId, [...(undos.get(sessionId) ?? []), at]);
  }
  return ({ sessionId = "", at }: ChangeBatch): string => {
    const before = (undos.get(sessionId) ?? []).filter((t) => t < at).sort();
    const last = before.at(-1);
    return last === undefined ? sessionId : `${sessionId}@${last}`;
  };
};

/**
 * Batches of one agent session or run form one entry at the position of its newest batch,
 * across other rows and across days. A bank sync run joins only consecutive batches.
 */
export const activityEntries = (batches: ChangeBatch[], all = batches): ActivityEntry[] => {
  const runKey = runKeys(all);
  const entries: ActivityEntry[] = [];
  const sessions = new Map<string, Extract<ActivityEntry, { kind: "session" }>>();
  for (const item of groupChanges(batches)) {
    if (item.kind === "group") {
      entries.push(item);
      continue;
    }
    const { batch } = item;
    const id = batch.sessionId;
    if (!id) {
      entries.push({ kind: "batch", batch });
    } else if (isSyncRun(batch)) {
      const last = entries.at(-1);
      const key = runKey(batch);
      if (last?.kind === "run" && last.key === key) last.batches.push(batch);
      else entries.push({ kind: "run", sessionId: id, key, batches: [batch] });
    } else {
      const found = sessions.get(id);
      if (found) found.batches.push(batch);
      else {
        const entry = { kind: "session" as const, sessionId: id, batches: [batch] };
        sessions.set(id, entry);
        entries.push(entry);
      }
    }
  }
  return entries;
};
