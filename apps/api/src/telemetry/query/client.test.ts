import { expect, it } from "vitest";
import { analyticsSql, type FetchPort } from "./client.ts";

const credentials = { accountId: "acct", token: "tok" };
const reply =
  (body: BodyInit, status = 200): FetchPort =>
  async () =>
    new Response(body, { status });

it("posts the sql with a bearer token and returns the rows", async () => {
  const seen: { url: string; init: RequestInit }[] = [];
  const port: FetchPort = async (url, init) => {
    seen.push({ url, init });
    return new Response(JSON.stringify({ data: [{ name: "a", p95: 3 }] }));
  };
  expect(await analyticsSql(credentials, "SELECT 1", port)).toEqual({
    ok: true,
    rows: [{ name: "a", p95: 3 }],
  });
  expect(seen[0]?.url).toBe(
    "https://api.cloudflare.com/client/v4/accounts/acct/analytics_engine/sql",
  );
  expect(seen[0]?.init.method).toBe("POST");
  expect(seen[0]?.init.body).toBe("SELECT 1");
  expect(seen[0]?.init.headers).toEqual({ authorization: "Bearer tok" });
});

it("reports an http error", async () => {
  expect(await analyticsSql(credentials, "x", reply("no", 403))).toEqual({
    ok: false,
    reason: "http",
    message: "Analytics returned HTTP 403.",
  });
});

it("reports malformed json and a body without rows", async () => {
  for (const body of ["{not json", JSON.stringify({ data: "nope" }), JSON.stringify([1])]) {
    const result = await analyticsSql(credentials, "x", reply(body));
    expect(result).toMatchObject({ ok: false, reason: "malformed" });
  }
});

it("reports a network failure without throwing and never echoes the token", async () => {
  const result = await analyticsSql(credentials, "x", async () => {
    throw new Error("boom tok");
  });
  expect(result).toEqual({ ok: false, reason: "network", message: "Analytics request failed." });
});
