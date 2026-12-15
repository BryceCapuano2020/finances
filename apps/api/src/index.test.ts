import { expect, it, vi } from "vitest";
import "../test/cloudflare-workers.ts";
import type { Env } from "./env.ts";
import { buildApp, runScheduled, sourcesFor } from "./index.ts";

const env = {} as Env;
const app = buildApp(env);

it("reports health", async () => {
  const res = await app.request("/health", {}, env);
  expect(res.status).toBe(200);
  expect(await res.json()).toEqual({ ok: true });
});

it("refuses everything else until Access is configured", async () => {
  const res = await app.request("/api/accounts", {}, env);
  expect(res.status).toBe(503);
});

it("keeps Monarch off unless MONARCH_ENABLED is true", () => {
  const names = (e: Partial<Env>) => sourcesFor({ ...env, ...e } as Env).map((s) => s.name);
  const mounted = (e: Partial<Env>) =>
    buildApp({ ...env, ...e } as Env).routes.some((r) => r.path.startsWith("/auth/monarch"));
  expect(names({})).toEqual(["plaid"]);
  expect(mounted({})).toBe(false);
  expect(names({ MONARCH_ENABLED: "true" })).toEqual(["plaid", "monarch"]);
  expect(mounted({ MONARCH_ENABLED: "true" })).toBe(true);
});

it("sends security headers on API responses", async () => {
  const res = await app.request("/health", {}, env);
  expect(res.headers.get("x-content-type-options")).toBe("nosniff");
  expect(res.headers.get("x-frame-options")).toBe("SAMEORIGIN");
  expect(res.headers.get("strict-transport-security")).toContain("max-age");
});

it("runs the bank sync and the price sync independently on the schedule", async () => {
  const ran: string[] = [];
  await runScheduled({ APP_TIME_ZONE: "UTC" } as Env, {
    sync: async () => void ran.push("sync"),
    prices: async () => {
      throw new Error("tiingo down");
    },
  });
  expect(ran).toEqual(["sync"]);
  const ran2: string[] = [];
  await runScheduled({} as Env, {
    sync: async () => {
      throw new Error("plaid down");
    },
    prices: async () => void ran2.push("prices"),
  });
  expect(ran2).toEqual(["prices"]);
});

const cronEvents = async (jobs: Record<string, () => Promise<void>>) => {
  const spy = vi.spyOn(console, "log").mockImplementation(() => undefined);
  const error = vi.spyOn(console, "error").mockImplementation(() => undefined);
  await runScheduled({} as Env, jobs);
  const events = spy.mock.calls.map((c) => c[0] as Record<string, unknown>);
  spy.mockRestore();
  error.mockRestore();
  return events;
};

it("logs cron.run with an ok outcome when every job succeeds", async () => {
  const events = await cronEvents({ sync: async () => undefined });
  expect(events).toEqual([
    { event: "cron.run", traceId: expect.any(String), items: 1, outcome: "ok" },
  ]);
});

it("logs cron.run with an error outcome when a sync throws", async () => {
  const events = await cronEvents({
    sync: async () => {
      throw new Error("plaid down");
    },
    prices: async () => undefined,
  });
  expect(events).toMatchObject([{ event: "cron.run", items: 2, outcome: "error" }]);
});

it("logs cron.run even when a job throws before returning a promise", async () => {
  const events = await cronEvents({
    sync: () => {
      throw new Error("sync threw synchronously");
    },
  });
  expect(events).toMatchObject([{ event: "cron.run", outcome: "error" }]);
});
