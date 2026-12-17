import { addDays, todayIso } from "@finances/core";

export const LIMITS = {
  previewAboveRows: 100,
  previewTtlMs: 10 * 60_000,
  callsPerMinute: 60,
  idempotencyTtlMs: 24 * 60 * 60_000,
};

type PreviewCheck = "ok" | "preview_mismatch" | "preview_expired";

interface Stored {
  args_hash: string;
  result_json: string;
}

export const argsHash = async (tool: string, args: unknown): Promise<string> => {
  const canonical = (v: unknown): unknown =>
    Array.isArray(v)
      ? v.map(canonical)
      : v && typeof v === "object"
        ? Object.fromEntries(
            Object.keys(v)
              .sort()
              .map((k) => [k, canonical((v as Record<string, unknown>)[k])]),
          )
        : v;
  const bytes = new TextEncoder().encode(JSON.stringify([tool, canonical(args)]));
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
};

export interface LimitStore {
  countCall(): Promise<{ ok: boolean; retryAfterSeconds: number }>;
  rowsUsedToday(): Promise<number>;
  addRows(rows: number): Promise<void>;
  resetsOn(): string;
  savePreview(
    tool: string,
    hash: string,
    rows: number,
  ): Promise<{ handle: string; expiresAt: string }>;
  checkPreview(handle: string, tool: string, hash: string): Promise<PreviewCheck>;
  replay(key: string): Promise<{ hash: string; result: unknown } | null>;
  changeOf(changeId: string): Promise<{ rows: number; summary: string } | null>;
  remember(key: string, hash: string, result: unknown, rows?: number): Promise<void>;
}

export const limitStore = (
  db: D1Database,
  connectionId: string,
  now: Date,
  timeZone: string | undefined,
  newId: () => string,
): LimitStore => {
  const at = now.toISOString();
  const today = todayIso(now, timeZone);
  const dayBucket = `d:${today}`;
  const minuteBucket = `m:${at.slice(0, 16)}`;
  const bump = (bucket: string, rows: number, calls: number) =>
    db
      .prepare(
        `INSERT INTO mcp_usage (connection_id, bucket, rows, calls) VALUES (?, ?, ?, ?)
         ON CONFLICT (connection_id, bucket) DO UPDATE SET rows = rows + excluded.rows, calls = calls + excluded.calls
         RETURNING rows, calls`,
      )
      .bind(connectionId, bucket, rows, calls)
      .first<{ rows: number; calls: number }>();

  return {
    async countCall() {
      const used = await bump(minuteBucket, 0, 1);
      return {
        ok: (used?.calls ?? 0) <= LIMITS.callsPerMinute,
        retryAfterSeconds: 60 - now.getUTCSeconds(),
      };
    },
    async rowsUsedToday() {
      const row = await db
        .prepare("SELECT rows FROM mcp_usage WHERE connection_id = ? AND bucket = ?")
        .bind(connectionId, dayBucket)
        .first<{ rows: number }>();
      return row?.rows ?? 0;
    },
    async addRows(rows) {
      await bump(dayBucket, rows, 0);
    },
    resetsOn: () => addDays(today, 1),
    async savePreview(tool, hash, rows) {
      const handle = newId();
      const expiresAt = new Date(now.getTime() + LIMITS.previewTtlMs).toISOString();
      await db
        .prepare(
          "INSERT INTO mcp_previews (handle, connection_id, tool, args_hash, rows, expires_at) VALUES (?, ?, ?, ?, ?, ?)",
        )
        .bind(handle, connectionId, tool, hash, rows, expiresAt)
        .run();
      return { handle, expiresAt };
    },
    async checkPreview(handle, tool, hash) {
      const row = await db
        .prepare(
          "SELECT tool, args_hash, expires_at FROM mcp_previews WHERE handle = ? AND connection_id = ?",
        )
        .bind(handle, connectionId)
        .first<{ tool: string; args_hash: string; expires_at: string }>();
      if (!row || row.tool !== tool || row.args_hash !== hash) return "preview_mismatch";
      return row.expires_at <= at ? "preview_expired" : "ok";
    },
    async replay(key) {
      const row = await db
        .prepare(
          "SELECT args_hash, result_json FROM mcp_idempotency WHERE connection_id = ? AND key = ?",
        )
        .bind(connectionId, key)
        .first<Stored>();
      return row ? { hash: row.args_hash, result: JSON.parse(row.result_json) } : null;
    },
    async changeOf(changeId) {
      const batch = await db
        .prepare("SELECT summary FROM change_batches WHERE id = ?")
        .bind(changeId)
        .first<{ summary: string | null }>();
      if (!batch) return null;
      const count = await db
        .prepare("SELECT COUNT(*) AS n FROM change_rows WHERE batch_id = ?")
        .bind(changeId)
        .first<{ n: number }>();
      return { rows: count?.n ?? 0, summary: batch.summary ?? "" };
    },
    async remember(key, hash, result, rows = 0) {
      await db.batch([
        db
          .prepare(
            `INSERT INTO mcp_usage (connection_id, bucket, rows, calls)
             SELECT ?1, ?2, ?3, 0 WHERE ?3 > 0 AND NOT EXISTS (
               SELECT 1 FROM mcp_idempotency WHERE connection_id = ?1 AND key = ?4
                 AND json_extract(result_json, '$.dry_run') IS NOT NULL)
             ON CONFLICT (connection_id, bucket) DO UPDATE SET rows = rows + excluded.rows`,
          )
          .bind(connectionId, dayBucket, rows, key),
        db
          .prepare(
            `INSERT INTO mcp_idempotency (connection_id, key, args_hash, result_json, created_at) VALUES (?, ?, ?, ?, ?)
             ON CONFLICT (connection_id, key) DO UPDATE SET result_json = excluded.result_json`,
          )
          .bind(connectionId, key, hash, JSON.stringify(result), at),
      ]);
    },
  };
};
