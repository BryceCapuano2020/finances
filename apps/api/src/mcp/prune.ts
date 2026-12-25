import { addDays, todayIso } from "@finances/core";
import { LIMITS } from "./limits.ts";

const SIGN_IN_PREFIXES = ["grant:", "token:"];

const dropOrphanedSignIns = async (db: D1Database, kv: KVNamespace) => {
  if (await db.prepare("SELECT 1 FROM mcp_connections LIMIT 1").first()) return;
  for (const prefix of SIGN_IN_PREFIXES) {
    let cursor: string | undefined;
    do {
      const page = await kv.list({ prefix, ...(cursor && { cursor }) });
      for (const { name } of page.keys) await kv.delete(name);
      cursor = page.list_complete ? undefined : page.cursor;
    } while (cursor);
  }
};

export const pruneMcp = async (db: D1Database, kv: KVNamespace, now: Date) => {
  const at = now.toISOString();
  const ago = (ms: number) => new Date(now.getTime() - ms).toISOString();
  const yesterday = addDays(todayIso(now), -1);
  await db.batch([
    db.prepare("DELETE FROM mcp_auth_requests WHERE expires_at <= ?").bind(at),
    db.prepare("DELETE FROM mcp_previews WHERE expires_at <= ?").bind(at),
    db
      .prepare("DELETE FROM mcp_idempotency WHERE created_at <= ?")
      .bind(ago(LIMITS.idempotencyTtlMs)),
    db
      .prepare(
        "DELETE FROM mcp_usage WHERE bucket LIKE 'm:%' OR (bucket LIKE 'd:%' AND bucket < ?)",
      )
      .bind(`d:${yesterday}`),
  ]);
  await dropOrphanedSignIns(db, kv);
};
