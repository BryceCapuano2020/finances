import { expect, it } from "vitest";
import { app } from "./index.ts";

it("reports health", async () => {
  const res = await app.request("/health");
  expect(res.status).toBe(200);
  expect(await res.json()).toEqual({ ok: true });
});

it("returns 404 for unknown routes", async () => {
  const res = await app.request("/nope");
  expect(res.status).toBe(404);
});
