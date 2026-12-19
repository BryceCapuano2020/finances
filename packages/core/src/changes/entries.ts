import { type ChangeGroup, groupChanges } from "./group.ts";
import type { ChangeBatch } from "./types.ts";

export type ActivityEntry =
  | { kind: "batch"; batch: ChangeBatch }
  | { kind: "group"; group: ChangeGroup }
  | { kind: "run"; sessionId: string; batches: ChangeBatch[] }
  | { kind: "session"; sessionId: string; batches: ChangeBatch[] };

const isSyncRun = (batch: ChangeBatch): boolean =>
  batch.actor.kind === "sync" && batch.sessionId !== undefined && batch.undoes === undefined;

/**
 * Batches of one agent session or run form one entry at the position of its newest batch,
 * across other rows and across days. A bank sync run joins only consecutive batches.
 */
export const activityEntries = (batches: ChangeBatch[]): ActivityEntry[] => {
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
      if (last?.kind === "run" && last.sessionId === id) last.batches.push(batch);
      else entries.push({ kind: "run", sessionId: id, batches: [batch] });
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
