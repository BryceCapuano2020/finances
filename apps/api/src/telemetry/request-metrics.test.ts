import { emptyDbCost, parseServerTiming } from "@finances/core";
import { Hono } from "hono";
import { expect, it, vi } from "vitest";
import "../../test/cloudflare-workers.ts";
import { testD1 } from "../../test/d1.ts";
import type { Env } from "../env.ts";
import { buildApp } from "../index.ts";
import { requestMetrics } from "./request-metrics.ts";
import { noopSink } from "./sink.ts";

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
  expect(names).toEqual(["db", "rows", "app"]);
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
    .use(requestMetrics(meter, noopSink))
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
    "rows",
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
