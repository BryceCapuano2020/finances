import { editMovesOlderTotals, type SplitLine, type Transaction } from "@finances/core";
import { type Change, request } from "./change.ts";
import { type Apply, findRow, mapRows, type World } from "./world.ts";

const withLines = (id: string, lines: SplitLine[]): Apply =>
  mapRows((t): Transaction => {
    if (t.id !== id) return t;
    const { splits: _, ...rest } = t;
    return lines.length ? { ...rest, splits: lines } : rest;
  });

export const splitChange = (world: World, id: string, lines: SplitLine[]): Change => {
  const before = findRow(world, id).splits ?? [];
  return {
    row: id,
    label: lines.length ? "Split saved" : "Split removed",
    apply: withLines(id, lines),
    requests: [request("PUT", `api/transactions/${id}/split`, { lines })],
    reread: editMovesOlderTotals(world.snapshot, id),
    undo: (_, now) => splitChange(now, id, before),
  };
};
