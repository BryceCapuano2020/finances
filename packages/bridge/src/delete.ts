import { deletionNeedsReread, editMovesOlderTotals, withoutTransactions } from "@finances/core";
import { type Change, request } from "./change.ts";
import { titleOf } from "./patch.ts";
import { findRow, type World } from "./world.ts";

export const deleteChange = (world: World, id: string): Change => {
  const tx = findRow(world, id);
  return {
    row: id,
    removes: [id],
    label: `Deleted ${titleOf(world, tx)}`,
    apply: (s) => withoutTransactions(s, new Set([id])),
    requests: [request("DELETE", "api/transactions", { ids: [id], unlink: true })],
    reread: deletionNeedsReread(world.snapshot, id) || editMovesOlderTotals(world.snapshot, id),
  };
};
