import { emptyDbCost, parseServerTiming } from "@finances/core";
import { Hono } from "hono";
import { expect, it, vi } from "vitest";
import "../../test/cloudflare-workers.ts";
import { testD1 } from "../../test/d1.ts";
import type { Env } from "../env.ts";
import { buildApp } from "../index.ts";
import { requestMetrics } from "./request-metrics.ts";
import { metricsSink } from "./sink.ts";

const open = () => ({ verify: async () => true });
const same = { "sec-fetch-site": "same-origin", "cf-access-jwt-assertion": "t" };

const setup = (dataset?: unknown) => {
  const env = { DB: testD1(), METRICS: dataset, APP_ORIGIN: "https://app.test" } as unknown as Env;
  return { env, app: buildApp(env, () => open()) };
};

const recorder = () => {
  const writeDataPoint = vi.fn();
  return { writeDataPoint, dataset: { writeDataPoint } };
};

it("labels a request with the route pattern, never the raw path", async () => {
  const { dataset, writeDataPoint } = recorder();
  const { app, env } = setup(dataset);
  await app.request("/api/connections/requests/abc-123", { headers: same }, env);
  const row = writeDataPoint.mock.calls[0]?.[0];
  expect(row.blobs[2]).toBe("GET /api/connections/requests/:id");
  expect(JSON.stringify(row)).not.toContain("abc-123");
});

it("sets Server-Timing with database cost and total", async () => {
  const { app, env } = setup();
  const res = await app.request("/api/accounts", { headers: same }, env);
  const names = parseServerTiming(res.headers.get("server-timing")).map((e) => e.name);
  expect(names).toEqual(["db", "app"]);
  expect(parseServerTiming(res.headers.get("server-timing"))[0]?.desc).toMatch(/^\d+ queries$/);
});

it("records one request point with query counts", async () => {
  const { dataset, writeDataPoint } = recorder();
  const { app, env } = setup(dataset);
  await app.request("/api/accounts", { headers: same }, env);
  expect(writeDataPoint).toHaveBeenCalledTimes(1);
  const row = writeDataPoint.mock.calls[0]?.[0];
  expect(row.blobs.slice(1, 5)).toEqual(["request", "GET /api/accounts", "GET", "200"]);
  expect(row.doubles[1]).toBeGreaterThan(0);
});

it("answers the same body when the sink throws", async () => {
  const throwing = {
    writeDataPoint: () => {
      throw new Error("down");
    },
  };
  const plain = setup();
  const broken = setup(throwing);
  const a = await plain.app.request("/api/accounts", { headers: same }, plain.env);
  const b = await broken.app.request("/api/accounts", { headers: same }, broken.env);
  expect(b.status).toBe(200);
  expect(await b.text()).toBe(await a.text());
});

const bare = (tracing?: object) => {
  const meter = { env: {} as Env, cost: emptyDbCost() };
  const app = new Hono<{ Bindings: Env }>()
    .use(requestMetrics(meter, metricsSink(undefined)))
    .use(async (c, next) => {
      await next();
      c.header("Server-Timing", "edge;dur=1");
    })
    .get("/things/:id", (c) => c.text("ok"));
  return (path: string) => app.request(path, {}, {}, { tracing } as unknown as ExecutionContext);
};

it("appends to a Server-Timing header already present", async () => {
  const res = await bare()("/things/1");
  expect(parseServerTiming(res.headers.get("server-timing")).map((e) => e.name)).toEqual([
    "edge",
    "db",
    "app",
  ]);
});

it("wraps the request in a span named after the route when tracing exists", async () => {
  const names: string[] = [];
  const tracing = {
    enterSpan: (_: string, run: (span: object) => unknown) =>
      run({ updateName: (name: string) => names.push(name) }),
  };
  await bare(tracing)("/things/9");
  expect(names).toEqual(["GET /things/:id"]);
});

it("runs without tracing", async () => {
  expect((await bare()("/things/9")).status).toBe(200);
});

it("measures refused requests too", async () => {
  const { dataset, writeDataPoint } = recorder();
  const { app, env } = setup(dataset);
  const res = await app.request("/api/accounts", {}, env);
  expect([res.status, writeDataPoint.mock.calls[0]?.[0].blobs[4]]).toEqual([401, "401"]);
});

const lines = () => {
  const spy = vi.spyOn(console, "log").mockImplementation(() => undefined);
  return {
    spy,
    events: () => spy.mock.calls.map((c) => c[0] as Record<string, unknown>),
  };
};

it("tags every event of a request with the browser trace and session ids", async () => {
  const log = lines();
  const { app, env } = setup();
  const res = await app.request(
    "/api/metrics",
    {
      method: "POST",
      headers: {
        ...same,
        "content-type": "application/json",
        "x-ingot-trace": "trace-abc-123",
        "x-ingot-session": "sess-abc-123",
      },
      body: JSON.stringify([
        {
          kind: "client-error",
          surface: "toast",
          code: "network",
          action: "none",
          route: "/x",
        },
      ]),
    },
    env,
  );
  const events = log.events();
  expect(events.map((e) => e.event)).toEqual(["client.error", "request.done"]);
  for (const e of events)
    expect(e).toMatchObject({ traceId: "trace-abc-123", sessionId: "sess-abc-123" });
  expect(res.headers.get("x-ingot-trace")).toBe("trace-abc-123");
  log.spy.mockRestore();
});

it("logs request.done once with route, status, queries and outcome", async () => {
  const log = lines();
  const { app, env } = setup();
  await app.request("/api/accounts", { headers: same }, env);
  const done = log.events().filter((e) => e.event === "request.done");
  expect(done).toHaveLength(1);
  expect(done[0]).toMatchObject({ route: "GET /api/accounts", status: 200, outcome: "ok" });
  expect(done[0]?.traceId).toEqual(expect.any(String));
  log.spy.mockRestore();
});

it("records the trace id as a blob on the request point", async () => {
  const log = lines();
  const { dataset, writeDataPoint } = recorder();
  const { app, env } = setup(dataset);
  await app.request(
    "/api/accounts",
    { headers: { ...same, "x-ingot-trace": "trace-abc-123" } },
    env,
  );
  expect(writeDataPoint.mock.calls[0]?.[0].blobs[5]).toBe("trace-abc-123");
  log.spy.mockRestore();
});

it("never changes a response when logging fails", async () => {
  const spy = vi.spyOn(console, "log").mockImplementation(() => {
    throw new Error("log down");
  });
  const { app, env } = setup();
  const res = await app.request("/api/accounts", { headers: same }, env);
  expect(res.status).toBe(200);
  spy.mockRestore();
});

it("never changes a response when the analytics dataset throws", async () => {
  const { app, env } = setup({
    writeDataPoint: () => {
      throw new Error("analytics down");
    },
  });
  const res = await app.request("/api/accounts", { headers: same }, env);
  expect(res.status).toBe(200);
});

it("prefers the ids in a client error body over the request headers", async () => {
  const log = lines();
  const { app, env } = setup();
  await app.request(
    "/api/metrics",
    {
      method: "POST",
      headers: {
        ...same,
        "content-type": "application/json",
        "x-ingot-trace": "trace-header-1",
        "x-ingot-session": "sess-header-1",
      },
      body: JSON.stringify([
        {
          kind: "client-error",
          code: "render",
          surface: "boundary",
          action: "none",
          route: "/x",
          traceId: "trace-body-001",
          sessionId: "sess-body-001",
        },
      ]),
    },
    env,
  );
  const events = log.events();
  expect(events[0]).toMatchObject({
    event: "client.error",
    traceId: "trace-body-001",
    sessionId: "sess-body-001",
  });
  expect(events[1]).toMatchObject({
    event: "request.done",
    traceId: "trace-header-1",
    sessionId: "sess-header-1",
  });
  log.spy.mockRestore();
});
