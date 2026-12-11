import { rec, tryParse, unwrap } from "./json.ts";

export type FetchFn = typeof fetch;

export interface McpAuth {
  token(): Promise<string>;
  refresh(): Promise<string>;
}

export type ToolCaller = (tool: string, args: Record<string, unknown>) => Promise<unknown>;

const PROTOCOL_VERSION = "2025-06-18";

export const parseSse = (text: string): unknown[] =>
  text
    .split(/\r?\n\r?\n/)
    .map((block) =>
      block
        .split(/\r?\n/)
        .filter((line) => line.startsWith("data:"))
        .map((line) => line.slice(5).trimStart())
        .join("\n"),
    )
    .filter((data) => data !== "")
    .map(tryParse);

const readMessage = async (res: Response, id: number): Promise<Record<string, unknown>> => {
  const text = await res.text();
  const type = res.headers.get("content-type") ?? "";
  const messages = type.includes("text/event-stream") ? parseSse(text) : [tryParse(text)];
  const found = messages.map(rec).find((m) => m.id === id);
  if (!found) throw new Error(`MCP response missing for request ${id}`);
  return found;
};

export const toolText = (result: Record<string, unknown>): unknown => {
  const content = Array.isArray(result.content) ? result.content : [];
  const text = content
    .map(rec)
    .filter((c) => c.type === "text" && typeof c.text === "string")
    .map((c) => c.text as string)
    .join("\n");
  if (result.isError === true) throw new Error(`MCP tool error: ${text.slice(0, 200)}`);
  return unwrap(text !== "" ? text : (result.structuredContent ?? null));
};

export const connectMcp = async (
  url: string,
  auth: McpAuth,
  fetchFn: FetchFn,
): Promise<ToolCaller> => {
  let sessionId: string | null = null;
  let nextId = 0;

  const post = async (body: Record<string, unknown>): Promise<Response> => {
    const send = async (token: string) =>
      fetchFn(url, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          accept: "application/json, text/event-stream",
          authorization: `Bearer ${token}`,
          "mcp-protocol-version": PROTOCOL_VERSION,
          ...(sessionId ? { "mcp-session-id": sessionId } : {}),
        },
        body: JSON.stringify(body),
      });
    let res = await send(await auth.token());
    if (res.status === 401) res = await send(await auth.refresh());
    if (!res.ok) throw new Error(`MCP request failed with ${res.status}`);
    return res;
  };

  const request = async (method: string, params: Record<string, unknown>) => {
    const id = ++nextId;
    const res = await post({ jsonrpc: "2.0", id, method, params });
    sessionId = res.headers.get("mcp-session-id") ?? sessionId;
    const message = await readMessage(res, id);
    if (message.error) throw new Error(`MCP ${method} failed: ${JSON.stringify(message.error)}`);
    return rec(message.result);
  };

  await request("initialize", {
    protocolVersion: PROTOCOL_VERSION,
    capabilities: {},
    clientInfo: { name: "finances", version: "0.0.0" },
  });
  await post({ jsonrpc: "2.0", method: "notifications/initialized" });

  return async (tool, args) =>
    toolText(await request("tools/call", { name: tool, arguments: args }));
};
