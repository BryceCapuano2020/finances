import { insufficientScope, type OAuthResourceAuth } from "@cloudflare/workers-oauth-provider";
import { createMcpHandler } from "agents/mcp/server";
import type { Env } from "../env.ts";
import { envFor, userFor } from "../store/asker.ts";
import { emitFor } from "../telemetry/context.ts";
import { liveConnection } from "./auth/grants.ts";
import { toolContext } from "./context.ts";
import {
  type AgentLedger,
  type ConnectionInfo,
  isWrite,
  type PlaidPort,
  type ToolDef,
} from "./contract.ts";
import { limitStore } from "./limits.ts";
import { READ, WRITE } from "./scopes.ts";
import { mcpServer } from "./server.ts";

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

const invalidToken = (env: Env) =>
  new Response(JSON.stringify({ error: "invalid_token" }), {
    status: 401,
    headers: {
      "content-type": "application/json",
      "www-authenticate": `Bearer error="invalid_token", resource_metadata="${env.APP_ORIGIN}/.well-known/oauth-protected-resource/mcp"`,
    },
  });

const newId = () => crypto.randomUUID();

export type PlaidFactory = (
  env: Env,
  ledger: AgentLedger,
  waitUntil: (p: Promise<unknown>) => void,
) => PlaidPort;

export const mcpApiHandler = (tools: readonly ToolDef[], plaid?: PlaidFactory) => ({
  async fetch(request: Request, bindings: Env, ctx: ExecutionContext) {
    const env = envFor(bindings, userFor({ by: "assistant" }));
    const { auth, props } = ctx as unknown as Authed;
    if (!auth) return invalidToken(env);
    const now = new Date();
    const found = await liveConnection(env, props?.connectionId, now);
    if (!found) return invalidToken(env);
    const connection: ConnectionInfo = {
      ...found,
      scopes: found.scopes.filter((s) => auth.scope.includes(s)),
    };
    const writes = new Set(tools.filter(isWrite).map((t) => t.name));
    const asksWrite = (await messages(request)).some((m) => writes.has(calledTool(m) ?? ""));
    if (asksWrite && !connection.scopes.includes(WRITE))
      return insufficientScope(auth, [READ, WRITE]);
    const mcpSessionId = request.headers.get("mcp-session-id");
    const prepare = async (tool: ToolDef) => ({
      context: (
        summary: string,
        idempotency?: { key: string; hash: string },
        usage?: { bucket: string; rows: number },
        runSessionId?: string,
      ) =>
        toolContext({
          db: env.DB,
          connection,
          call: {
            tool: tool.name,
            summary,
            ...(mcpSessionId && { sessionId: mcpSessionId }),
            ...(idempotency && { idempotency }),
            ...(usage && { usage }),
            ...(runSessionId && { runSessionId }),
          },
          now,
          timeZone: env.APP_TIME_ZONE,
          plaid: plaid && ((ledger) => plaid(env, ledger, (p) => ctx.waitUntil(p))),
        }),
      limits: limitStore(env.DB, connection.id, now, env.APP_TIME_ZONE, newId),
    });
    return createMcpHandler(() =>
      mcpServer(tools, connection, prepare, (tool, ok, ms) =>
        emitFor(env, "mcp.tool", { tool, ok, ms }),
      ),
    )(request, env, ctx);
  },
});
