import { type ChangeActor, recategorizeTransactions, type TransactionState } from "@finances/core";
import type { CommandRunner } from "./run.ts";

export const ALL_RULES: ChangeActor = { kind: "rule", ruleId: "all", name: "All rules" };

export interface SyncRecategorize {
  recategorize(rows: TransactionState[], sessionId?: string): Promise<void>;
}

const existing = async (db: D1Database, rows: TransactionState[]) => {
  const found = await db
    .prepare("SELECT id FROM transactions WHERE id IN (SELECT value FROM json_each(?))")
    .bind(JSON.stringify(rows.map((r) => r.id)))
    .all<{ id: string }>();
  const ids = new Set(found.results.map((r) => r.id));
  return rows.filter((r) => ids.has(r.id));
};

export const syncRecategorize = (db: D1Database, commands: CommandRunner): SyncRecategorize => ({
  async recategorize(rows, sessionId) {
    const present = await existing(db, rows);
    if (!present.length) return;
    const outcome = await commands.run(recategorizeTransactions, present, {
      actor: ALL_RULES,
      ...(sessionId ? { sessionId } : {}),
    });
    if (!outcome.ok) throw new Error(outcome.message);
  },
});
