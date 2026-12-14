import { insufficientScope, type OAuthResourceAuth } from "@cloudflare/workers-oauth-provider";
import { createMcpHandler } from "agents/mcp/server";
import type { Env } from "../env.ts";
import { liveConnection } from "./auth/grants.ts";
import { toolContext } from "./context.ts";
import { type ConnectionInfo, isWrite, type ToolDef } from "./contract.ts";
import { limitStore } from "./limits.ts";
import { READ, WRITE } from "./scopes.ts";
import { mcpServer } from "./server.ts";
import { resolveSession } from "./session.ts";

type Authed = { auth?: OAuthResourceAuth; props?: { connectionId?: string } };

const messages = async (request: Request): Promise<unknown[]> => {
  if (request.method !== "POST") return [];
  const body = await request
    .clone()
    .json()
    .catch(() => null);
  return Array.isArray(body) ? body : [body];
};

const calledTool = (message: unknown) => {
  const m = message as { method?: unknown; params?: { name?: unknown } } | null;
  return m?.method === "tools/call" ? String(m.params?.name) : null;
};

const invalidToken = () =>
  new Response(JSON.stringify({ error: "invalid_token" }), {
    status: 401,
    headers: {
      "content-type": "application/json",
      "www-authenticate": 'Bearer error="invalid_token"',
    },
  });

const newId = () => crypto.randomUUID();

export const mcpApiHandler = (tools: readonly ToolDef[]) => ({
  async fetch(request: Request, env: Env, ctx: ExecutionContext) {
    const { auth, props } = ctx as unknown as Authed;
    if (!auth) return invalidToken();
    const now = new Date();
    const found = await liveConnection(env, props?.connectionId, now);
    if (!found) return invalidToken();
    const connection: ConnectionInfo = {
      ...found,
      scopes: found.scopes.filter((s) => auth.scope.includes(s)),
    };
    const writes = new Set(tools.filter(isWrite).map((t) => t.name));
    const asksWrite = (await messages(request)).some((m) => writes.has(calledTool(m) ?? ""));
    if (asksWrite && !connection.scopes.includes(WRITE))
      return insufficientScope(auth, [READ, WRITE]);
    const mcpSessionId = request.headers.get("mcp-session-id");
    const prepare = async (tool: ToolDef) => {
      const sessionId = await resolveSession(
        env.DB,
        connection.id,
        mcpSessionId,
        now,
        newId,
        isWrite(tool),
      );
      return {
        ctx: toolContext({ db: env.DB, connection, sessionId, now, timeZone: env.APP_TIME_ZONE }),
        limits: limitStore(env.DB, connection.id, now, env.APP_TIME_ZONE, newId),
      };
    };
    return createMcpHandler(() => mcpServer(tools, connection, prepare))(request, env, ctx);
  },
});
