import { expect, it } from "vitest";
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
