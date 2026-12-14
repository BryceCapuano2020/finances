import { addDays, todayIso } from "@finances/core";
import { LIMITS } from "./limits.ts";
import { SESSION_IDLE_MS } from "./session.ts";

export const pruneMcp = async (db: D1Database, now: Date) => {
  const at = now.toISOString();
  const ago = (ms: number) => new Date(now.getTime() - ms).toISOString();
  const yesterday = addDays(todayIso(now), -1);
  await db.batch([
    db.prepare("DELETE FROM mcp_auth_requests WHERE expires_at <= ?").bind(at),
    db.prepare("DELETE FROM mcp_previews WHERE expires_at <= ?").bind(at),
    db
      .prepare("DELETE FROM mcp_idempotency WHERE created_at <= ?")
      .bind(ago(LIMITS.idempotencyTtlMs)),
    db.prepare("DELETE FROM mcp_sessions WHERE last_write_at <= ?").bind(ago(SESSION_IDLE_MS)),
    db
      .prepare(
        "DELETE FROM mcp_usage WHERE bucket LIKE 'm:%' OR (bucket LIKE 'd:%' AND bucket < ?)",
      )
      .bind(`d:${yesterday}`),
  ]);
};
