import { insufficientScope, type OAuthResourceAuth } from "@cloudflare/workers-oauth-provider";
import { createMcpHandler } from "agents/mcp/server";
import { d1Ledger } from "../db/ledger.ts";
import type { Env } from "../env.ts";
import { canWrite, READ, WRITE } from "./scopes.ts";
import { mcpServer, writeTools } from "./server.ts";

type AuthedContext = ExecutionContext & { auth?: OAuthResourceAuth };

const messages = async (request: Request): Promise<unknown[]> => {
  if (request.method !== "POST") return [];
  const body = await request
    .clone()
    .json()
    .catch(() => null);
  return Array.isArray(body) ? body : [body];
};

const callsWriteTool = (message: unknown) => {
  const m = message as { method?: unknown; params?: { name?: unknown } } | null;
  return m?.method === "tools/call" && writeTools.has(String(m.params?.name));
};

export const mcpApiHandler = {
  async fetch(request: Request, env: Env, ctx: AuthedContext) {
    const auth = ctx.auth;
    if (!auth) return new Response("unauthorized", { status: 401 });
    if (!canWrite(auth.scope) && (await messages(request)).some(callsWriteTool))
      return insufficientScope(auth, [READ, WRITE]);
    const handler = createMcpHandler(({ authInfo }) =>
      mcpServer(d1Ledger(env.DB), authInfo?.scopes ?? []),
    );
    return handler(request, env, ctx);
  },
};
