import { expect, it } from "vitest";
import type { Env } from "./env.ts";
import { buildApp } from "./index.ts";

const env = { BASELINE_TOKEN: "t" } as Env;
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
