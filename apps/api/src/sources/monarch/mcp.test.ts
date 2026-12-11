import { describe, expect, it } from "vitest";
import { fakeMonarch, MCP_URL } from "./fake.ts";
import { connectMcp, parseSse, toolText } from "./mcp.ts";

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

  it("surfaces tool errors", () => {
    expect(() => toolText({ isError: true, content: [{ type: "text", text: "bad" }] })).toThrow(
      "bad",
    );
  });

  it("parses multi-event SSE bodies", () => {
    expect(parseSse('event: a\ndata: {"id":1}\n\ndata: {"id":2}\n\n')).toEqual([
      { id: 1 },
      { id: 2 },
    ]);
  });
});
