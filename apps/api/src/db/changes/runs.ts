import { sessionPending } from "@finances/core";
import { changeBatch } from "./read.ts";
import { sessionBatches } from "./session.ts";

interface AgentRun {
  sessionId: string;
  runId: string;
  name: string;
  startedAt: string;
  undone: boolean;
}

type StartedRun = { kind: "created" | "same"; run: AgentRun } | { kind: "conflict" };

export interface LedgerRuns {
  runOf(runId: string): Promise<AgentRun | null>;
  startRun(runId: string, name: string): Promise<StartedRun>;
}

interface RunRow {
  id: string;
  run_id: string;
  name: string;
  started_at: string;
}

const toRun = (r: RunRow, undone: boolean): AgentRun => ({
  sessionId: r.id,
  runId: r.run_id,
  name: r.name,
  startedAt: r.started_at,
  undone,
});

/**
 * A run is undone when it has batches and none of them can still be undone, the same rule as
 * core's runSummary. Derived from the batches, so undoing an undo reopens the run. Stops at the
 * first pending batch, so a live run costs one batch read.
 */
const isUndone = async (db: D1Database, sessionId: string): Promise<boolean> => {
  const all = await sessionBatches(db, sessionId);
  for (const { id, undoes, undoneBy } of all) {
    if (undoes || undoneBy) continue;
    const batch = await changeBatch(db, id);
    if (batch && sessionPending([batch]).length) return false;
  }
  return all.length > 0;
};

export const ledgerRuns = (
  db: D1Database,
  connectionId: string | null,
  now: () => string,
): LedgerRuns => {
  const find = async (runId: string) =>
    connectionId === null
      ? null
      : await db
          .prepare(
            "SELECT id, run_id, name, started_at FROM agent_runs WHERE connection_id = ? AND run_id = ?",
          )
          .bind(connectionId, runId)
          .first<RunRow>();
  const settle = async (row: RunRow | null, name: string): Promise<StartedRun | null> => {
    if (!row) return null;
    const undone = await isUndone(db, row.id);
    return row.name === name && !undone
      ? { kind: "same", run: toRun(row, false) }
      : { kind: "conflict" };
  };
  return {
    async runOf(runId) {
      const row = await find(runId);
      return row ? toRun(row, await isUndone(db, row.id)) : null;
    },
    async startRun(runId, name) {
      const known = await settle(await find(runId), name);
      if (known) return known;
      if (connectionId === null) return { kind: "conflict" };
      await db
        .prepare(
          "INSERT OR IGNORE INTO agent_runs (id, connection_id, run_id, name, started_at) VALUES (?, ?, ?, ?, ?)",
        )
        .bind(crypto.randomUUID(), connectionId, runId, name, now())
        .run();
      const row = await find(runId);
      const settled = await settle(row, name);
      return settled?.kind === "same" && row
        ? { kind: "created", run: toRun(row, false) }
        : { kind: "conflict" };
    },
  };
};
