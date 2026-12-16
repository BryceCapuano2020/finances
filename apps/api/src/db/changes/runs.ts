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
  undone_at: string | null;
}

const toRun = (r: RunRow): AgentRun => ({
  sessionId: r.id,
  runId: r.run_id,
  name: r.name,
  startedAt: r.started_at,
  undone: r.undone_at !== null,
});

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
            "SELECT id, run_id, name, started_at, undone_at FROM agent_runs WHERE connection_id = ? AND run_id = ?",
          )
          .bind(connectionId, runId)
          .first<RunRow>();
  const settle = (row: RunRow | null, name: string): StartedRun | null =>
    row
      ? row.name === name && row.undone_at === null
        ? { kind: "same", run: toRun(row) }
        : { kind: "conflict" }
      : null;
  return {
    async runOf(runId) {
      const row = await find(runId);
      return row ? toRun(row) : null;
    },
    async startRun(runId, name) {
      const known = settle(await find(runId), name);
      if (known) return known;
      if (connectionId === null) return { kind: "conflict" };
      await db
        .prepare(
          "INSERT OR IGNORE INTO agent_runs (id, connection_id, run_id, name, started_at) VALUES (?, ?, ?, ?, ?)",
        )
        .bind(crypto.randomUUID(), connectionId, runId, name, now())
        .run();
      const row = await find(runId);
      const settled = settle(row, name);
      return settled?.kind === "same" && row
        ? { kind: "created", run: toRun(row) }
        : { kind: "conflict" };
    },
  };
};
