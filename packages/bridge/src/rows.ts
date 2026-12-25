import { movedCopy, type Transaction } from "@finances/core";
import { type Change, type Reply, request } from "./change.ts";
import { applyRows, inverse, needsReread, type TxPatch } from "./patch.ts";
import { type Apply, findRow, type World } from "./world.ts";

export const undoRows = (reply: Reply | undefined, restore: Apply): Change => {
  const unchanged = reply !== undefined && !reply.changeId;
  return {
    label: null,
    apply: unchanged ? (s) => s : restore,
    requests: reply?.changeId ? [request("POST", `api/changes/${reply.changeId}/undo`)] : [],
  };
};

export const rowsChange = (world: World, ids: string[], set: TxPatch): Change => {
  const found = ids.map((id) => findRow(world, id));
  const targets =
    set.categoryId === undefined ? found : found.filter((t: Transaction) => !t.splits?.length);
  const sent = targets.map((t) => t.id);
  const left = ids.length - sent.length;
  const category = world.snapshot.categories.find((c) => c.id === set.categoryId);
  const message = (skipped: number) => {
    if (set.categoryId === undefined) return `Marked ${ids.length} reviewed`;
    if (skipped) return movedCopy(ids.length, skipped);
    return `Moved ${ids.length} to ${category?.name ?? "Uncategorized"}`;
  };
  const skippedBy = ([reply]: Reply[]) => new Set(reply?.skipped?.map((s) => s.id));
  const written = (replies: Reply[]) => {
    const skipped = skippedBy(replies);
    return targets.filter((t) => !skipped.has(t.id));
  };
  const reread = needsReread(world, sent, set);
  return {
    label: message(left),
    row: ids[0],
    apply: applyRows(sent.map((id) => ({ id, set }))),
    requests: sent.length ? [request("PATCH", "api/transactions", { ids: sent, set })] : [],
    reread,
    settle: (replies) => applyRows(written(replies).map((t) => ({ id: t.id, set }))),
    settledLabel: (replies) => {
      const skipped = skippedBy(replies).size;
      return skipped ? message(left + skipped) : null;
    },
    undo: (replies) => ({
      ...undoRows(
        replies[0],
        applyRows(written(replies).map((t) => ({ id: t.id, set: inverse(t, set) }))),
      ),
      row: ids[0],
      reread,
    }),
  };
};
