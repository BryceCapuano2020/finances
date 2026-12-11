import { expect, it } from "vitest";
import { app } from "./index.ts";

it("reports health", async () => {
  const res = await app.request("/health");
  expect(res.status).toBe(200);
  expect(await res.json()).toEqual({ ok: true });
});

it("refuses everything else until Access is configured", async () => {
  const res = await app.request("/api/accounts", {}, { BASELINE_TOKEN: "t" });
  expect(res.status).toBe(503);
});
