import type { AuthRequest } from "@cloudflare/workers-oauth-provider";
import type { ConnectionInfo, Scope } from "../contract.ts";

export const IDLE_EXPIRY_MS = 30 * 86_400_000;
export const AUTH_REQUEST_TTL_MS = 10 * 60_000;

interface ConnectionRow {
  id: string;
  client_id: string;
  client_name: string;
  user_id: string;
  scopes: string;
  account_ids_json: string;
  daily_row_cap: number;
  created_at: string;
  last_used_at: string;
  revoked_at: string | null;
}

export interface Connection extends ConnectionInfo {
  userId: string;
  createdAt: string;
  lastUsedAt: string;
  revokedAt: string | null;
}

const toConnection = (r: ConnectionRow): Connection => ({
  id: r.id,
  clientId: r.client_id,
  clientName: r.client_name,
  userId: r.user_id,
  scopes: r.scopes.split(" ").filter(Boolean) as Scope[],
  accountIds: JSON.parse(r.account_ids_json),
  dailyRowCap: r.daily_row_cap,
  createdAt: r.created_at,
  lastUsedAt: r.last_used_at,
  revokedAt: r.revoked_at,
});

export interface StoredAuthRequest {
  id: string;
  request: AuthRequest;
  clientName: string;
}

export const connectionsStore = (db: D1Database) => ({
  async insert(c: Omit<Connection, "revokedAt" | "lastUsedAt">) {
    await db
      .prepare(
        `INSERT INTO mcp_connections (id, client_id, client_name, user_id, scopes, account_ids_json, daily_row_cap, created_at, last_used_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .bind(
        c.id,
        c.clientId,
        c.clientName,
        c.userId,
        c.scopes.join(" "),
        JSON.stringify(c.accountIds),
        c.dailyRowCap,
        c.createdAt,
        c.createdAt,
      )
      .run();
  },
  async endShown(id: string, shown: string[], at: string, defaultCap: number) {
    const ended = `revoked_at IS NULL AND id <> ?1 AND id IN (SELECT value FROM json_each(?2))
      AND client_id = (SELECT client_id FROM mcp_connections WHERE id = ?1 AND revoked_at IS NULL)`;
    const ids = JSON.stringify(shown);
    const [found] = await db.batch<ConnectionRow>([
      db.prepare(`SELECT * FROM mcp_connections WHERE ${ended}`).bind(id, ids),
      db
        .prepare(
          `UPDATE mcp_connections SET daily_row_cap = COALESCE(
             MIN(
               (SELECT MIN(daily_row_cap) FROM mcp_connections WHERE ${ended}),
               CASE WHEN daily_row_cap = ?3 THEN 9e999 ELSE daily_row_cap END
             ),
             daily_row_cap)
           WHERE id = ?1`,
        )
        .bind(id, ids, defaultCap),
      db.prepare(`UPDATE mcp_connections SET revoked_at = ?3 WHERE ${ended}`).bind(id, ids, at),
    ]);
    return (found?.results ?? []).map(toConnection);
  },
  async byId(id: string) {
    const row = await db
      .prepare("SELECT * FROM mcp_connections WHERE id = ?")
      .bind(id)
      .first<ConnectionRow>();
    return row ? toConnection(row) : null;
  },
  async active() {
    const { results } = await db
      .prepare("SELECT * FROM mcp_connections WHERE revoked_at IS NULL ORDER BY created_at DESC")
      .all<ConnectionRow>();
    return results.map(toConnection);
  },
  async touch(id: string, at: string) {
    await db.prepare("UPDATE mcp_connections SET last_used_at = ? WHERE id = ?").bind(at, id).run();
  },
  async revoke(id: string, at: string) {
    await db
      .prepare("UPDATE mcp_connections SET revoked_at = ? WHERE id = ? AND revoked_at IS NULL")
      .bind(at, id)
      .run();
  },
  async setCap(id: string, cap: number) {
    const r = await db
      .prepare("UPDATE mcp_connections SET daily_row_cap = ? WHERE id = ? AND revoked_at IS NULL")
      .bind(cap, id)
      .run();
    return r.meta.changes > 0;
  },
  async rowsOn(day: string) {
    const { results } = await db
      .prepare("SELECT connection_id, rows FROM mcp_usage WHERE bucket = ?")
      .bind(`d:${day}`)
      .all<{ connection_id: string; rows: number }>();
    return new Map(results.map((r) => [r.connection_id, r.rows]));
  },
  async saveRequest(r: StoredAuthRequest, expiresAt: string) {
    await db
      .prepare(
        "INSERT INTO mcp_auth_requests (id, request_json, client_name, expires_at) VALUES (?, ?, ?, ?)",
      )
      .bind(r.id, JSON.stringify(r.request), r.clientName, expiresAt)
      .run();
  },
  async request(id: string, at: string): Promise<StoredAuthRequest | null> {
    const row = await db
      .prepare("SELECT * FROM mcp_auth_requests WHERE id = ? AND expires_at > ?")
      .bind(id, at)
      .first<{ id: string; request_json: string; client_name: string }>();
    return row
      ? { id: row.id, request: JSON.parse(row.request_json), clientName: row.client_name }
      : null;
  },
  async dropRequest(id: string) {
    const r = await db.prepare("DELETE FROM mcp_auth_requests WHERE id = ?").bind(id).run();
    return r.meta.changes > 0;
  },
});
