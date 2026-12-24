import type { AgentCall, ChangeActor, SyncCounts } from "@finances/core";
import { bumpUsage } from "../usage.ts";
import { capturedKeys, labelSql, snapshotSql, storedKeys } from "./snapshot.ts";
import { tracked } from "./tracked.ts";

export interface Capture {
  table: string;
  keys: string;
  params: unknown[];
}

export const capture = (table: string, keys: string, ...params: unknown[]): Capture => ({
  table,
  keys,
  params,
});

export const byKey = (table: string, ...key: unknown[]) =>
  capture(table, `SELECT ${key.map((_, i) => `? AS k${i}`).join(", ")}`, ...key);

export const byIds = (table: string, ids: string[]) =>
  capture(table, "SELECT value AS k0 FROM json_each(?)", JSON.stringify(ids));

const keyedRows = (table: string) =>
  `SELECT ${tracked(table)
    .keys.map((_, i) => `json_extract(value, '$[${i}]') AS k${i}`)
    .join(", ")} FROM json_each(?)`;

export const byKeys = (table: string, keys: unknown[][]) =>
  capture(table, keyedRows(table), JSON.stringify(keys));

const before = (db: D1Database, batchId: string, c: Capture) => {
  const def = tracked(c.table);
  const keys = capturedKeys(def);
  const [label, date, amount] = labelSql(def, keys);
  return db
    .prepare(
      `INSERT OR IGNORE INTO change_rows (batch_id, tbl, key_json, before_json, label, label_date, amount_cents)
       SELECT ?, '${def.table}', json_array(${keys.join(", ")}), ${snapshotSql(def, keys)}, ${label}, ${date}, ${amount}
       FROM (${c.keys}) k`,
    )
    .bind(batchId, ...c.params);
};

const after = (db: D1Database, batchId: string, table: string) => {
  const def = tracked(table);
  const keys = storedKeys(def);
  const [label, date, amount] = labelSql(def, keys);
  return db
    .prepare(
      `UPDATE change_rows SET after_json = ${snapshotSql(def, keys)},
         label = COALESCE(label, ${label}), label_date = COALESCE(label_date, ${date}),
         amount_cents = COALESCE(amount_cents, ${amount})
       WHERE batch_id = ? AND tbl = '${def.table}'`,
    )
    .bind(batchId);
};

interface WriteOptions {
  actor?: ChangeActor;
  undoes?: string;
  id?: string;
  sessionId?: string;
  connectionId?: string;
  counts?: SyncCounts;
  targets?: string[];
  first?: D1PreparedStatement[];
}

export interface ChangeLog {
  write(
    captures: Capture[],
    statements: D1PreparedStatement[],
    options?: WriteOptions,
  ): Promise<D1Result[]>;
  logged(
    captures: Capture[],
    statements: D1PreparedStatement[],
    options?: WriteOptions,
  ): D1PreparedStatement[];
  syncBatch(source: string, counts: SyncCounts): D1PreparedStatement;
  callBatch: string | null;
  claimedBatch(): string | null;
}

const SESSION_GAP_MS = 30 * 60 * 1000;

const sessionStart = (at: string) => new Date(Date.parse(at) - SESSION_GAP_MS).toISOString();

export const changeLog = (
  db: D1Database,
  actor: ChangeActor,
  now: () => string,
  call?: AgentCall,
): ChangeLog => {
  const callBatch = call ? crypto.randomUUID() : null;
  const connectionId = actor.kind === "agent" ? (actor.connectionId ?? null) : null;
  let claimed: string | null = null;

  const claimCall = (batchId: string) => {
    if (claimed || !connectionId) return [];
    claimed = batchId;
    const { idempotency, usage } = call ?? {};
    return [
      ...(idempotency
        ? [
            db
              .prepare(
                "INSERT INTO mcp_idempotency (connection_id, key, args_hash, result_json, created_at) VALUES (?, ?, ?, ?, ?)",
              )
              .bind(
                connectionId,
                idempotency.key,
                idempotency.hash,
                JSON.stringify({ change_id: batchId }),
                now(),
              ),
          ]
        : []),
      ...(usage?.rows ? [bumpUsage(db, connectionId, usage.bucket, usage.rows, 0)] : []),
    ];
  };

  const open = (
    id: string,
    who: ChangeActor,
    extra: {
      undoes?: string;
      targets?: string[];
      counts?: SyncCounts;
      sessionId?: string;
      connectionId?: string;
    },
  ) => {
    const at = now();
    return db
      .prepare(
        `INSERT OR IGNORE INTO change_batches
           (id, at, actor_json, undoes, counts_json, connection_id, session_id, tool, summary, run_owner)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, COALESCE(?12, ?13, CASE WHEN ?7 IS NULL THEN NULL ELSE COALESCE((SELECT ?8 WHERE ?8 NOT IN (SELECT id FROM agent_runs)
            AND NOT EXISTS (SELECT 1 FROM change_batches WHERE session_id = ?8 AND connection_id IS NOT ?6)),
           (SELECT session_id FROM change_batches
            WHERE ?6 IS NOT NULL AND connection_id = ?6 AND session_id IS NOT NULL AND at >= ?9
              AND session_id NOT IN (SELECT id FROM agent_runs)
            ORDER BY seq DESC LIMIT 1), ?10) END), ?7, ?11,
           (SELECT CASE WHEN COUNT(DISTINCT owner) > 1 THEN '*' ELSE MAX(owner) END FROM (
              SELECT run_owner AS owner FROM change_batches WHERE id IN (SELECT value FROM json_each(?14))
              UNION ALL SELECT connection_id FROM agent_runs WHERE id = COALESCE(?12, ?13))))`,
      )
      .bind(
        id,
        at,
        JSON.stringify(who),
        extra.undoes ?? null,
        extra.counts ? JSON.stringify(extra.counts) : null,
        extra.connectionId ?? connectionId,
        call?.tool ?? null,
        call?.sessionId ?? null,
        sessionStart(at),
        crypto.randomUUID(),
        call?.summary ?? null,
        extra.sessionId ?? null,
        call?.runSessionId ?? null,
        JSON.stringify(extra.targets ?? (extra.undoes ? [extra.undoes] : [])),
      );
  };

  const logged = (
    captures: Capture[],
    statements: D1PreparedStatement[],
    options: WriteOptions = {},
  ) => {
    const id = options.id ?? callBatch ?? crypto.randomUUID();
    const who = call ? actor : (options.actor ?? actor);
    const tables = [...new Set(captures.map((c) => c.table))];
    return [
      ...claimCall(id),
      open(id, who, options),
      ...(options.first ?? []),
      ...captures.map((c) => before(db, id, c)),
      ...statements,
      ...tables.map((t) => after(db, id, t)),
      db
        .prepare("DELETE FROM change_rows WHERE batch_id = ? AND before_json IS after_json")
        .bind(id),
      db
        .prepare(
          "DELETE FROM change_batches WHERE id = ?1 AND NOT EXISTS (SELECT 1 FROM change_rows WHERE batch_id = ?1)",
        )
        .bind(id),
    ];
  };

  return {
    async write(captures, statements, options = {}) {
      const results = await db.batch(logged(captures, statements, options));
      const from = 1 + (options.first?.length ?? 0) + captures.length;
      return results.slice(from, from + statements.length);
    },
    logged,

    syncBatch: (source, counts) => open(crypto.randomUUID(), { kind: "sync", source }, { counts }),
    callBatch,
    claimedBatch: () => claimed,
  };
};
