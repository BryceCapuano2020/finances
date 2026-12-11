import {
  accountsResult,
  budgetResult,
  categoriesResult,
  goalsResult,
  netWorthResult,
  recurringResult,
  rulesResult,
  transactionsResult,
  wrapResult,
} from "./fixtures.ts";

export const MCP_URL = "https://mcp.example.test/mcp";
export const AUTH_ORIGIN = "https://auth.example.test";

export interface Seen {
  url: string;
  method: string;
  headers: Headers;
  body: string;
}

export interface FakeOptions {
  validTokens?: Set<string>;
  sse?: boolean;
  pages?: unknown[];
  toolResults?: Record<string, unknown>;
  tokenResponse?: Record<string, unknown>;
  tokenStatus?: number;
  metadata?: Record<string, unknown>;
  registerStatus?: number;
}

const json = (body: unknown, init: ResponseInit = {}) =>
  new Response(JSON.stringify(body), {
    ...init,
    headers: { "content-type": "application/json", ...init.headers },
  });

export const fakeMonarch = (options: FakeOptions = {}) => {
  const seen: Seen[] = [];
  const valid = options.validTokens ?? new Set(["access-1"]);
  const pages = options.pages ?? [transactionsResult];
  const tools: Record<string, unknown> = {
    GetAccounts: accountsResult,
    GetCategories: categoriesResult,
    GetBudget: budgetResult,
    GetRecurring: recurringResult,
    GetGoals: goalsResult,
    GetNetWorthHistory: netWorthResult,
    ListRules: rulesResult,
    ...options.toolResults,
  };
  const toolCalls: { name: string; args: Record<string, unknown> }[] = [];

  const reply = (id: number, result: unknown) => {
    const message = { jsonrpc: "2.0", id, result };
    return options.sse
      ? new Response(`event: message\ndata: ${JSON.stringify(message)}\n\n`, {
          headers: { "content-type": "text/event-stream", "mcp-session-id": "sess-1" },
        })
      : json(message, { headers: { "mcp-session-id": "sess-1" } });
  };

  const fetchFn: typeof fetch = async (input, init) => {
    const url = String(input);
    const method = init?.method ?? "GET";
    const body = init?.body ? String(init.body) : "";
    seen.push({ url, method, headers: new Headers(init?.headers), body });
    if (url === `${new URL(MCP_URL).origin}/.well-known/oauth-protected-resource/mcp`)
      return json({ resource: MCP_URL, authorization_servers: [AUTH_ORIGIN] });
    if (url === `${AUTH_ORIGIN}/.well-known/oauth-authorization-server`)
      return json({
        authorization_endpoint: `${AUTH_ORIGIN}/authorize`,
        token_endpoint: `${AUTH_ORIGIN}/token`,
        registration_endpoint: `${AUTH_ORIGIN}/register`,
        ...options.metadata,
      });
    if (url === `${AUTH_ORIGIN}/register`)
      return options.registerStatus
        ? json({ error: "invalid_client_metadata" }, { status: options.registerStatus })
        : json({ client_id: "client-1" }, { status: 201 });
    if (url === `${AUTH_ORIGIN}/token`)
      return json(
        options.tokenResponse ?? {
          access_token: "access-2",
          refresh_token: "refresh-2",
          expires_in: 3600,
        },
        { status: options.tokenStatus ?? 200 },
      );
    if (url !== MCP_URL) return new Response("not found", { status: 404 });
    const token = new Headers(init?.headers).get("authorization")?.replace("Bearer ", "") ?? "";
    if (!valid.has(token)) return new Response("no", { status: 401 });
    const rpc = JSON.parse(body) as {
      id?: number;
      method: string;
      params?: Record<string, unknown>;
    };
    if (rpc.id === undefined) return new Response(null, { status: 202 });
    if (rpc.method === "initialize") return reply(rpc.id, { protocolVersion: "2025-06-18" });
    const name = String(rpc.params?.name);
    const args = (rpc.params?.arguments ?? {}) as Record<string, unknown>;
    toolCalls.push({ name, args });
    const value =
      name === "GetTransactions"
        ? pages[Math.min(Number(args.offset) / 100, pages.length - 1)]
        : tools[name];
    return reply(rpc.id, { content: [{ type: "text", text: JSON.stringify(wrapResult(value)) }] });
  };

  return { fetchFn, seen, toolCalls };
};
