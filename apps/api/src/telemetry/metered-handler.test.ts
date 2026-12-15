import { expect, it, vi } from "vitest";
import { testD1 } from "../../test/d1.ts";
import type { Env } from "../env.ts";
import { meteredHandler } from "./metered-handler.ts";

const call = (handle: (env: Env) => Promise<Response>, dataset: unknown) =>
  meteredHandler("/mcp", (_request, env) => handle(env))(
    new Request("https://app.test/mcp", { method: "POST" }),
    { DB: testD1(), METRICS: dataset } as unknown as Env,
    {} as ExecutionContext,
  );

it("records one request point with the database cost", async () => {
  const writeDataPoint = vi.fn();
  await call(
    async (env) => {
      await env.DB.prepare("SELECT 1").all();
      return new Response("ok");
    },
    { writeDataPoint },
  );
  const row = writeDataPoint.mock.calls[0]?.[0];
  expect(row.blobs.slice(1, 5)).toEqual(["request", "POST /mcp", "POST", "200"]);
  expect(row.doubles[1]).toBe(1);
});

it("returns the response when the sink throws", async () => {
  const dataset = {
    writeDataPoint: () => {
      throw new Error("down");
    },
  };
  const res = await call(async () => new Response("body", { status: 202 }), dataset);
  expect([res.status, await res.text()]).toEqual([202, "body"]);
});

it("logs request.done with the caller's trace id", async () => {
  const spy = vi.spyOn(console, "log").mockImplementation(() => undefined);
  await meteredHandler("/mcp", async () => new Response("ok", { status: 500 }))(
    new Request("https://app.test/mcp", {
      method: "POST",
      headers: { "x-ingot-trace": "trace-mcp-123" },
    }),
    { DB: testD1() } as unknown as Env,
    {} as ExecutionContext,
  );
  expect(spy.mock.calls[0]?.[0]).toMatchObject({
    event: "request.done",
    traceId: "trace-mcp-123",
    route: "POST /mcp",
    status: 500,
    outcome: "error",
  });
  spy.mockRestore();
});
