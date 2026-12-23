import { beforeEach, expect, it, vi } from "vitest";
import { ORIGIN, testWorker } from "../../test/mcp-worker.ts";
import { JOB_PROMPTS } from "./prompts/index.ts";
import { ordered, TOOLS } from "./registry.ts";
import { PLAID_TOOLS } from "./tools/plaid/index.ts";
import { READ_TOOLS } from "./tools/read/index.ts";
import { WRITE_TOOLS } from "./tools/write/index.ts";

const READ_NAMES = READ_TOOLS.map((t) => t.name);
const PLAID_NAMES = PLAID_TOOLS.map((t) => t.name);

let w: Awaited<ReturnType<typeof testWorker>>;
beforeEach(async () => {
  w = await testWorker();
});

it("challenges an unauthenticated call with the resource metadata address", async () => {
  const res = await w.call("/mcp", { method: "POST", body: "{}" });
  expect(res.status).toBe(401);
  const challenge = res.headers.get("www-authenticate") ?? "";
  expect(challenge).toContain(
    `resource_metadata="${ORIGIN}/.well-known/oauth-protected-resource/mcp"`,
  );
});

it("serves protected resource and authorization server metadata", async () => {
  const resource = await w.call("/.well-known/oauth-protected-resource/mcp");
  expect(await resource.json()).toMatchObject({
    resource: `${ORIGIN}/mcp`,
    resource_name: "Ingot",
  });
  const server = await w.call("/.well-known/oauth-authorization-server");
  expect(await server.json()).toMatchObject({
    authorization_endpoint: `${ORIGIN}/oauth/authorize`,
    scopes_supported: ["ledger:read", "ledger:write"],
  });
});

it.each([
  ["2025 stateless", "legacy" as const],
  ["2026-07-28", { pin: "2026-07-28" }],
])("lists only read tools for a read grant over %s", async (_label, mode) => {
  const { access_token, scope } = await w.tokenFor("ledger:read");
  expect(scope).toBe("ledger:read");
  const client = await w.connect(access_token, mode);
  const { tools } = await client.listTools();
  const others = ["export_data", "list_connections", "get_bank_matches"];
  expect(tools.map((t) => t.name)).toEqual([...READ_NAMES, ...others, "ping"]);
  const result = await client.callTool({ name: "ping", arguments: {} });
  expect(result.structuredContent).toEqual({ accounts: 2 });
  await client.close();
});

it("lists and gets the packaged job prompts", async () => {
  const { access_token } = await w.tokenFor("ledger:read");
  const client = await w.connect(access_token, { pin: "2026-07-28" });
  expect(client.getServerCapabilities()?.prompts).toBeDefined();
  const { prompts } = await client.listPrompts();
  expect(prompts.map((p) => p.name)).toEqual(JOB_PROMPTS.map((p) => p.name));
  const got = await client.getPrompt({ name: "find-leaks" });
  expect(got.messages[0]?.content).toMatchObject({ type: "text" });
  expect(JSON.stringify(got.messages)).toContain("get_recurring");
  await client.close();
});

it("refuses a write tool on a read grant with 403 naming ledger:write", async () => {
  const { access_token } = await w.tokenFor("ledger:read");
  const res = await w.rpc(access_token, "tools/call", {
    name: "test_write",
    arguments: { rows: 1, note: "x" },
  });
  expect(res.status).toBe(403);
  const challenge = res.headers.get("www-authenticate") ?? "";
  expect(challenge).toContain('error="insufficient_scope"');
  expect(challenge).toContain('scope="ledger:read ledger:write"');
});

it("lists and runs write tools for a write grant, with derived schemas", async () => {
  const { access_token } = await w.tokenFor("ledger:read ledger:write");
  const client = await w.connect(access_token, { pin: "2026-07-28" });
  const { tools } = await client.listTools();
  expect(tools.map((t) => t.name)).toEqual([
    ...ordered(TOOLS).map((t) => t.name),
    "ping",
    "test_write",
    "test_undo",
  ]);
  expect(tools.find((t) => t.name === "test_write")?.inputSchema).toMatchObject({
    required: ["rows", "note"],
    properties: { note: { type: "string", maxLength: 2000 }, dry_run: { type: "boolean" } },
  });
  const result = await client.callTool({ name: "test_write", arguments: { rows: 2, note: "x" } });
  expect(result.structuredContent).toMatchObject({ rows_changed: 2, daily_rows_left: 4998 });
  const refused = await client.callTool({
    name: "test_write",
    arguments: { rows: 200, note: "x" },
  });
  expect(refused.isError).toBe(true);
  expect(refused.structuredContent).toMatchObject({ error: { code: "dry_run_required" } });
  await client.close();
});

it("logs mcp.tool with the tool name, outcome and duration", async () => {
  const spy = vi.spyOn(console, "log").mockImplementation(() => undefined);
  const { access_token } = await w.tokenFor("ledger:read ledger:write");
  const client = await w.connect(access_token, { pin: "2026-07-28" });
  await client.callTool({ name: "test_write", arguments: { rows: 2, note: "x" } });
  await client.close();
  const events = spy.mock.calls.map((c) => c[0] as Record<string, unknown>);
  spy.mockRestore();
  expect(events.filter((e) => e.event === "mcp.tool")).toEqual([
    {
      event: "mcp.tool",
      traceId: expect.any(String),
      tool: "test_write",
      ok: true,
      ms: expect.any(Number),
    },
  ]);
});

const TOOLS_LIST_CAP_BYTES = 95_000;

it("keeps tools/list with both scopes under the size cap", async () => {
  const { access_token } = await w.tokenFor("ledger:read ledger:write");
  const client = await w.connect(access_token, { pin: "2026-07-28" });
  const names = new Set([...READ_NAMES, ...WRITE_TOOLS.map((t) => t.name), ...PLAID_NAMES]);
  const { tools } = await client.listTools();
  const bytes = new TextEncoder().encode(
    JSON.stringify({ tools: tools.filter((t) => names.has(t.name)) }),
  ).length;
  expect(bytes).toBeLessThan(TOOLS_LIST_CAP_BYTES);
  await client.close();
});

it("says what the shared arguments mean once, in the instructions", async () => {
  const { access_token } = await w.tokenFor("ledger:read ledger:write");
  const client = await w.connect(access_token, { pin: "2026-07-28" });
  const { tools } = await client.listTools();
  const served = JSON.stringify(tools);
  const shared = ["dry_run", "idempotency_key", "preview_handle", "expected", "run_id"];
  for (const name of shared) expect(client.getInstructions()).toContain(name);
  const write = tools.find((t) => t.name === "set_preferences");
  const properties = write?.inputSchema.properties as Record<string, { description?: string }>;
  for (const name of shared) expect(properties[name]).toBeDefined();
  for (const name of shared) expect(properties[name]?.description).toBeUndefined();
  expect(served).not.toContain("A replay returns the first result");
  expect(served).not.toContain("detailed adds raw fields");
  await client.close();
});

it("rotates the refresh token on use", async () => {
  const first = await w.tokenFor("ledger:read");
  const refresh = (token: string) =>
    w.call("/oauth/token", {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        grant_type: "refresh_token",
        refresh_token: token,
        client_id: first.clientId,
      }).toString(),
    });
  const res = await refresh(first.refresh_token);
  expect(res.status).toBe(200);
  const second = (await res.json()) as { refresh_token: string };
  expect(second.refresh_token).not.toBe(first.refresh_token);
  expect((await refresh(second.refresh_token)).status).toBe(200);
  expect((await refresh(first.refresh_token)).status).toBe(400);
});

it("refuses a token issued for another resource", async () => {
  const { access_token } = await w.tokenFor("ledger:read");
  w.env.APP_ORIGIN = "http://127.0.0.1:8787";
  expect((await w.rpc(access_token, "tools/list", {})).status).toBe(401);
});

it("expires a connection unused for 30 days and refuses a revoked one", async () => {
  const { access_token } = await w.tokenFor("ledger:read");
  expect((await w.rpc(access_token, "tools/list", {})).status).toBe(200);
  await w.env.DB.prepare("UPDATE mcp_connections SET last_used_at = '2020-01-01T00:00:00Z'").run();
  expect((await w.rpc(access_token, "tools/list", {})).status).toBe(401);
  const row = await w.env.DB.prepare("SELECT revoked_at FROM mcp_connections").first<{
    revoked_at: string | null;
  }>();
  expect(row?.revoked_at).not.toBeNull();
  const again = await w.tokenFor("ledger:read");
  await w.env.DB.prepare("UPDATE mcp_connections SET revoked_at = '2026-01-01T00:00:00Z'").run();
  const revoked = await w.rpc(again.access_token, "tools/list", {});
  expect(revoked.status).toBe(401);
  expect(revoked.headers.get("www-authenticate")).toContain(
    `resource_metadata="${ORIGIN}/.well-known/oauth-protected-resource/mcp"`,
  );
});

it("records each connection with read only unless write was asked for", async () => {
  await w.tokenFor("ledger:read");
  await w.tokenFor("ledger:read ledger:write");
  const { results } = await w.env.DB.prepare(
    "SELECT client_name, scopes, account_ids_json, daily_row_cap FROM mcp_connections ORDER BY scopes",
  ).all();
  expect(results).toEqual([
    {
      client_name: "Test client",
      scopes: "ledger:read",
      account_ids_json: '"all"',
      daily_row_cap: 5000,
    },
    {
      client_name: "Test client",
      scopes: "ledger:read ledger:write",
      account_ids_json: '"all"',
      daily_row_cap: 5000,
    },
  ]);
});

it("auto-approves only on a loopback host with the dev flag", async () => {
  w.env.MCP_DEV_AUTO_APPROVE = undefined as unknown as string;
  expect((await w.call("/oauth/authorize?client_id=x")).status).toBe(503);
  w.env.MCP_DEV_AUTO_APPROVE = "true";
  w.env.APP_ORIGIN = "https://example.test";
  expect((await w.call("/oauth/authorize?client_id=x", {}, "https://example.test")).status).toBe(
    503,
  );
  w.env.APP_ORIGIN = ORIGIN;
  expect((await w.call("/oauth/authorize?client_id=unknown")).status).toBe(400);
});
