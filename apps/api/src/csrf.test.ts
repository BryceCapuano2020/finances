import { Hono } from "hono";
import { expect, it } from "vitest";
import { sameOriginWrites } from "./csrf.ts";

const app = new Hono()
  .use(sameOriginWrites(() => "https://app.test"))
  .all("*", (c) => c.text("ok"));

const send = (method: string, headers: Record<string, string>, path = "/api/x") =>
  app.request(path, { method, headers, body: method === "GET" ? null : "{}" });

it("allows reads from anywhere", async () => {
  expect((await send("GET", { "sec-fetch-site": "cross-site" })).status).toBe(200);
});

it("allows same-origin JSON writes", async () => {
  const res = await send("PATCH", {
    "sec-fetch-site": "same-origin",
    "content-type": "application/json",
  });
  expect(res.status).toBe(200);
});

it("rejects cross-site writes", async () => {
  const res = await send("POST", {
    cookie: "CF_Authorization=x",
    "sec-fetch-site": "cross-site",
    "content-type": "application/json",
  });
  expect(res.status).toBe(403);
});

it("falls back to Origin when Sec-Fetch-Site is missing", async () => {
  const ok = await send("POST", { origin: "https://app.test", "content-type": "application/json" });
  const bad = await send("POST", {
    cookie: "CF_Authorization=x",
    origin: "https://evil.test",
    "content-type": "application/json",
  });
  expect([ok.status, bad.status]).toEqual([200, 403]);
});

it("rejects writes whose body is not JSON", async () => {
  const res = await send("POST", { "sec-fetch-site": "same-origin", "content-type": "text/plain" });
  expect(res.status).toBe(415);
});

it("leaves the signed Plaid webhook alone", async () => {
  const res = await send("POST", { "content-type": "application/json" }, "/webhooks/plaid");
  expect(res.status).toBe(200);
});

it("allows cookie-less JSON writes from a native client", async () => {
  const res = await send("PATCH", { "content-type": "application/json" });
  expect(res.status).toBe(200);
});

it("still refuses a cookie-bearing write with no origin", async () => {
  const res = await send("PATCH", {
    cookie: "CF_Authorization=x",
    "content-type": "application/json",
  });
  expect(res.status).toBe(403);
});

it("still requires JSON from a native client", async () => {
  const res = await send("POST", { "content-type": "text/plain" });
  expect(res.status).toBe(415);
});
