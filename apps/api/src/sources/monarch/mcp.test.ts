import { describe, expect, it } from "vitest";
import { fakeMonarch, MCP_URL } from "../../../test/monarch/fake.ts";
import { connectMcp, type FetchFn } from "./mcp.ts";

const auth = (tokens: string[]) => {
  const queue = [...tokens];
  let current = queue.shift() ?? "";
  return {
    refreshes: () => tokens.length - queue.length - 1,
    token: async () => current,
    refresh: async () => {
      current = queue.shift() ?? current;
      return current;
    },
  };
};

// A server that answers every request with what `reply` makes for its id.
const answering =
  (reply: (id: number) => Response): FetchFn =>
  async (_, init) =>
    reply((JSON.parse(String(init?.body)) as { id: number }).id);

describe("mcp client", () => {
  it("initializes, sends the session id and unwraps JSON results", async () => {
    const fake = fakeMonarch();
    const call = await connectMcp(MCP_URL, auth(["access-1"]), fake.fetchFn);
    expect(await call("GetGoals", { intent: "savings_goals" })).toMatchObject({
      goals: [{ id: "gl1" }],
    });
    const methods = fake.seen.map((s) => (s.body ? JSON.parse(s.body).method : ""));
    expect(methods).toEqual(["initialize", "notifications/initialized", "tools/call"]);
    expect(fake.seen[2]?.headers.get("mcp-session-id")).toBe("sess-1");
    expect(fake.seen[0]?.headers.get("authorization")).toBe("Bearer access-1");
  });

  it("reads SSE responses", async () => {
    const fake = fakeMonarch({ sse: true });
    const call = await connectMcp(MCP_URL, auth(["access-1"]), fake.fetchFn);
    expect(await call("GetGoals", {})).toMatchObject({ goals: [{ id: "gl1" }] });
  });

  it("refreshes once on 401 and retries", async () => {
    const fake = fakeMonarch({ validTokens: new Set(["fresh"]) });
    const a = auth(["stale", "fresh"]);
    const call = await connectMcp(MCP_URL, a, fake.fetchFn);
    expect(await call("GetGoals", {})).toBeTruthy();
    expect(a.refreshes()).toBe(1);
  });

  it("fails when the retry is still unauthorized", async () => {
    const fake = fakeMonarch({ validTokens: new Set() });
    await expect(connectMcp(MCP_URL, auth(["a", "b"]), fake.fetchFn)).rejects.toThrow("401");
  });

  it("surfaces tool errors", async () => {
    const result = { isError: true, content: [{ type: "text", text: "bad" }] };
    const server = answering((id) => Response.json({ id, result }));
    const call = await connectMcp(MCP_URL, auth(["access-1"]), server);
    await expect(call("GetGoals", {})).rejects.toThrow("MCP tool error: bad");
  });

  it("parses multi-event SSE bodies", async () => {
    const server = answering((id) => {
      const note = 'event: a\ndata: {"method":"note"}';
      const reply = `event: b\ndata: {"id":${id},"result":{"structuredContent":{"ok":true}}}`;
      return new Response(`${note}\n\n${reply}\n\n`, {
        headers: { "content-type": "text/event-stream" },
      });
    });
    const call = await connectMcp(MCP_URL, auth(["access-1"]), server);
    expect(await call("GetGoals", {})).toEqual({ ok: true });
  });
});
