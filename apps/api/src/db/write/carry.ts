import { carryOverrides, removeTransactions } from "@finances/core";
import type { CommandRunner } from "./run.ts";

const idsTouching = async (db: D1Database, table: string, ends: [string, string], ids: string[]) =>
  (
    await db
      .prepare(
        `SELECT id FROM ${table} WHERE ${ends.map((end) => `${end} IN (SELECT value FROM json_each(?1))`).join(" OR ")}`,
      )
      .bind(JSON.stringify(ids))
      .all<{ id: string }>()
  ).results.map((r) => r.id);

const linksTouching = async (db: D1Database, ids: string[]) => ({
  pair_ids: await idsTouching(db, "transfer_pairs", ["out_id", "in_id"], ids),
  link_ids: await idsTouching(db, "payback_links", ["charge_id", "payback_id"], ids),
});

export const carryMoves = async (
  db: D1Database,
  commands: CommandRunner,
  moves: { from: string; to: string }[],
) => {
  if (!moves.length) return;
  const touched = moves.flatMap((m) => [m.from, m.to]);
  const outcome = await commands.run(carryOverrides, {
    moves,
    ...(await linksTouching(db, touched)),
  });
  if (!outcome.ok) throw new Error(outcome.message);
};

export const removeRows = async (db: D1Database, commands: CommandRunner, ids: string[]) => {
  if (!ids.length) return 0;
  const outcome = await commands.run(removeTransactions, {
    ids,
    ...(await linksTouching(db, ids)),
  });
  if (!outcome.ok) throw new Error(outcome.message);
  return outcome.plan.ops.filter((op) => op.kind === "delete" && op.table === "transactions")
    .length;
};
