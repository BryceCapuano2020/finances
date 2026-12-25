import { authorizationErrorRedirect, type OAuthHelpers } from "@cloudflare/workers-oauth-provider";
import { todayIso } from "@finances/core";
import { Hono } from "hono";
import { decodeJwt } from "jose";
import { type Connection, connectionsStore } from "../mcp/auth/connections-store.ts";
import { approve, revokeConnection } from "../mcp/auth/grants.ts";
import { TOOLS } from "../mcp/registry.ts";
import { WRITE } from "../mcp/scopes.ts";
import { toolCounts } from "../mcp/server.ts";

interface ConnectionsEnv {
  DB: D1Database;
  OAUTH_PROVIDER: OAuthHelpers;
  APP_TIME_ZONE?: string;
}

const MAX_DAILY_ROW_CAP = 100_000;

const accessEmail = (jwt: string | undefined) => {
  if (!jwt) return null;
  try {
    const { email } = decodeJwt(jwt);
    return typeof email === "string" && email ? email : null;
  } catch {
    return null;
  }
};

const view = (c: Connection, rowsToday: number) => ({
  id: c.id,
  client_id: c.clientId,
  client_name: c.clientName,
  scopes: c.scopes,
  account_ids: c.accountIds,
  daily_row_cap: c.dailyRowCap,
  rows_today: rowsToday,
  created_at: c.createdAt,
  last_used_at: c.lastUsedAt,
});

interface Decision {
  allow: boolean;
  write: boolean;
  endEarlier: string[];
  redirectUri: string;
}

const parseDecision = (body: unknown): Decision | null => {
  const b = (body ?? {}) as Record<"allow" | "write" | "end_earlier" | "redirect_uri", unknown>;
  if (typeof b.allow !== "boolean" || typeof b.redirect_uri !== "string") return null;
  if (b.write !== undefined && typeof b.write !== "boolean") return null;
  const ends = b.end_earlier === undefined ? [] : b.end_earlier;
  if (!Array.isArray(ends) || !ends.every((id) => typeof id === "string")) return null;
  return {
    allow: b.allow,
    write: b.write === true,
    endEarlier: ends,
    redirectUri: b.redirect_uri,
  };
};

const earlierOf = (live: Connection[], clientId: string) => {
  const same = live.filter((c) => c.clientId === clientId);
  const since = same.map((c) => c.createdAt).sort()[0];
  if (!since) return null;
  return { ids: same.map((c) => c.id), since, write: same.some((c) => c.scopes.includes(WRITE)) };
};

const parseCap = (body: unknown) => {
  const cap = (body as { daily_row_cap?: unknown } | null)?.daily_row_cap;
  return Number.isInteger(cap) && (cap as number) >= 0 && (cap as number) <= MAX_DAILY_ROW_CAP
    ? (cap as number)
    : null;
};

export const connectionRoutes = () => {
  const app = new Hono<{ Bindings: ConnectionsEnv }>();
  const store = (env: ConnectionsEnv) => connectionsStore(env.DB);

  app.get("/", async (c) => {
    const s = store(c.env);
    const rows = await s.rowsOn(todayIso(new Date(), c.env.APP_TIME_ZONE));
    return c.json((await s.active()).map((x) => view(x, rows.get(x.id) ?? 0)));
  });

  app.get("/requests/:id", async (c) => {
    const r = await store(c.env).request(c.req.param("id"), new Date().toISOString());
    if (!r) return c.json({ error: "request not found or expired" }, 404);
    return c.json({
      id: r.id,
      client_id: r.request.clientId,
      client_name: r.clientName,
      redirect_uri: r.request.redirectUri,
      scopes: r.request.scope,
      write_requested: r.request.scope.includes(WRITE),
      tool_counts: toolCounts(TOOLS),
      earlier: earlierOf(await store(c.env).active(), r.request.clientId),
    });
  });

  app.post("/requests/:id", async (c) => {
    const email = accessEmail(c.req.header("cf-access-jwt-assertion"));
    if (!email) return c.json({ error: "Access identity required" }, 401);
    const decision = parseDecision(await c.req.json().catch(() => null));
    if (!decision) return c.json({ error: "allow and redirect_uri are required" }, 400);
    const s = store(c.env);
    const r = await s.request(c.req.param("id"), new Date().toISOString());
    if (!r) return c.json({ error: "request not found or expired" }, 404);
    if (decision.redirectUri !== r.request.redirectUri)
      return c.json({ error: "return address does not match" }, 400);
    if (!(await s.dropRequest(r.id))) return c.json({ error: "request not found or expired" }, 404);
    if (!decision.allow)
      return c.json({ redirectTo: authorizationErrorRedirect(r.request, "access_denied") });
    const { id, redirectTo } = await approve(c.env, {
      request: r.request,
      clientName: r.clientName,
      userId: email,
      write: decision.write,
      endEarlier: decision.endEarlier,
      now: new Date(),
    });
    return c.json({ connection_id: id, redirectTo });
  });

  app.patch("/:id", async (c) => {
    const cap = parseCap(await c.req.json().catch(() => null));
    if (cap === null)
      return c.json(
        { error: `daily_row_cap must be an integer from 0 to ${MAX_DAILY_ROW_CAP}` },
        400,
      );
    if (!(await store(c.env).setCap(c.req.param("id"), cap)))
      return c.json({ error: "not found" }, 404);
    return c.json({ id: c.req.param("id"), daily_row_cap: cap });
  });

  app.delete("/:id", async (c) => {
    const found = await store(c.env).byId(c.req.param("id"));
    if (!found || found.revokedAt) return c.json({ error: "not found" }, 404);
    await revokeConnection(c.env, found, new Date());
    return c.body(null, 204);
  });

  return app;
};
