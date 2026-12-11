import { expect, it } from "vitest";
import type { Env } from "./env.ts";
import { buildApp, sourcesFor } from "./index.ts";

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
  expect(names({})).toEqual(["plaid", "snaptrade"]);
  expect(mounted({})).toBe(false);
  expect(names({ MONARCH_ENABLED: "true" })).toEqual(["plaid", "monarch", "snaptrade"]);
  expect(mounted({ MONARCH_ENABLED: "true" })).toBe(true);
});

it("sends security headers on API responses", async () => {
  const res = await app.request("/health", {}, env);
  expect(res.headers.get("x-content-type-options")).toBe("nosniff");
  expect(res.headers.get("x-frame-options")).toBe("SAMEORIGIN");
  expect(res.headers.get("strict-transport-security")).toContain("max-age");
});
