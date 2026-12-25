import { addDays, TOMBSTONES_TABLE, todayIso } from "@finances/core";
import { bumpUsage } from "../db/usage.ts";

export const LIMITS = {
  previewAboveRows: 100,
  previewTtlMs: 10 * 60_000,
  codeClaimTtlMs: 10 * 60_000,
  callsPerMinute: 60,
  idempotencyTtlMs: 24 * 60 * 60_000,
  resultPolls: 20,
  resultPollMs: 100,
  resultDueMs: 10_000,
};

type PreviewCheck = "ok" | "preview_mismatch" | "preview_expired";

interface StoredRow {
  args_hash: string;
  result_json: string;
  created_at: string;
}

export interface Stored {
  hash: string;
  result: unknown;
  createdAt: string;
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
  usageBucket(): string;
  resetsOn(): string;
  savePreview(
    tool: string,
    hash: string,
    rows: number,
  ): Promise<{ handle: string; expiresAt: string }>;
  checkPreview(handle: string, tool: string, hash: string): Promise<PreviewCheck>;
  replay(key: string): Promise<Stored | null>;
  changeOf(changeId: string): Promise<{ rows: number; summary: string } | null>;
  /** Keeps the first result saved; `claimed` names the change whose placeholder it may fill. */
  remember(key: string, hash: string, result: unknown, claimed: string | null): Promise<void>;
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
    bumpUsage(db, connectionId, bucket, rows, calls).first<{ rows: number; calls: number }>();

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
    usageBucket: () => dayBucket,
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
          "SELECT args_hash, result_json, created_at FROM mcp_idempotency WHERE connection_id = ? AND key = ?",
        )
        .bind(connectionId, key)
        .first<StoredRow>();
      if (!row) return null;
      const result = JSON.parse(row.result_json);
      return { hash: row.args_hash, result, createdAt: row.created_at };
    },
    async changeOf(changeId) {
      const batch = await db
        .prepare("SELECT summary FROM change_batches WHERE id = ?")
        .bind(changeId)
        .first<{ summary: string | null }>();
      if (!batch) return null;
      const count = await db
        .prepare("SELECT COUNT(*) AS n FROM change_rows WHERE batch_id = ? AND tbl <> ?")
        .bind(changeId, TOMBSTONES_TABLE)
        .first<{ n: number }>();
      return { rows: count?.n ?? 0, summary: batch.summary ?? "" };
    },
    async remember(key, hash, result, claimed) {
      await db
        .prepare(
          `INSERT INTO mcp_idempotency (connection_id, key, args_hash, result_json, created_at) VALUES (?, ?, ?, ?, ?)
           ON CONFLICT (connection_id, key) DO UPDATE SET result_json = excluded.result_json
           WHERE result_json = json_object('change_id', ?)`,
        )
        .bind(connectionId, key, hash, JSON.stringify(result), at, claimed)
        .run();
    },
  };
};
