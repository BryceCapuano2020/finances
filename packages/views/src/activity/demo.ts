import { activityEntries, type ChangeBatch, groupUndoRows } from "@finances/core";
import { changedSince, demoChanges } from "./demo-changes.ts";
import {
  applyGroupUndo,
  applyUndo,
  demoUndo,
  groupUndoBatch,
  sessionKey,
  sessionPending,
  shownBatches,
  skippedLabel,
} from "./log.ts";

export interface Op {
  kind: "batch" | "group" | "session" | "run" | "resume";
  id: string;
  ids?: string[];
  itemId?: string | null;
  done: string;
  key?: string;
}

export interface Replayed {
  batches: ChangeBatch[];
  skipped: Record<string, number>;
  paused: Set<string>;
  toast: string | null;
  lastSkipped: number;
}

const DEMO_CLOCK = "T15:30:00Z";

export const demoBanks = [
  { itemId: "item1", institutionName: "Example Bank", status: "live" },
  { itemId: "item3", institutionName: "Example Brokerage", status: "live" },
  { itemId: "item7", institutionName: "Maple Savings", status: "live" },
];

export const replay = (ops: Op[], today: string): Replayed => {
  let batches = demoChanges();
  let made = 0;
  let toast: string | null = null;
  let lastSkipped = 0;
  const skipped: Record<string, number> = {};
  const paused = new Set<string>();
  const at = `${today}${DEMO_CLOCK}`;
  const undoEach = (targets: ChangeBatch[]) => {
    const all = targets.map((b) => demoUndo(b, `undo-${++made}`, at, changedSince));
    const result = { batches: all.map((r) => r.batch), skipped: all.flatMap((r) => r.skipped) };
    batches = applyUndo(batches, result);
    return result.skipped.length;
  };
  for (const op of ops) {
    let count = 0;
    if (op.kind === "batch") {
      count = undoEach(batches.filter((b) => b.id === op.id));
      if (count > 0) skipped[op.key ?? op.id] = count;
    } else if (op.kind === "session") {
      count = undoEach(sessionPending(batches.filter((b) => b.sessionId === op.id)));
      if (count > 0) skipped[sessionKey(op.id)] = count;
    } else if (op.kind === "run") {
      undoEach(batches.filter((b) => b.sessionId === op.id && !b.undoes && !b.undoneBy));
      if (op.itemId) paused.add(op.itemId);
    } else if (op.kind === "resume") {
      paused.delete(op.id);
    } else {
      const entry = activityEntries(shownBatches(batches)).find(
        (e) => e.kind === "group" && e.group.batches.some((b) => op.ids?.includes(b.id)),
      );
      if (entry?.kind === "group" && groupUndoRows(entry.group).length > 0) {
        batches = applyGroupUndo(
          batches,
          entry.group.batches.map((b) => b.id),
          groupUndoBatch(entry.group, `undo-${++made}`, at),
        );
      }
    }
    lastSkipped = count;
    toast = count > 0 ? `${op.done}, ${skippedLabel(count)}` : op.done;
  }
  return { batches, skipped, paused, toast, lastSkipped };
};
