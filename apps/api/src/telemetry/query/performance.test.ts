import { asTenantKey, SINGLE_TENANT } from "@finances/core";
import { expect, it } from "vitest";
import { analyticsCredentials, performanceSource, performanceSourceFor } from "./performance.ts";

const credentials = { accountId: "acct", token: "tok" };
const respond = (data: unknown) => async () => new Response(JSON.stringify({ data }));

it("rounds action rows", async () => {
  const source = performanceSource(
    credentials,
    SINGLE_TENANT,
    respond([{ name: "review.next", count: "40.4", p50: 12.34, p95: 99.96 }]),
  );
  expect(await source("actions", 7)).toEqual({
    status: "ok",
    rows: [{ name: "review.next", count: 40, p50_ms: 12.3, p95_ms: 100 }],
  });
});

it("adds database cost to route rows", async () => {
  const source = performanceSource(
    credentials,
    SINGLE_TENANT,
    respond([{ name: "/api/x", count: 3, p50: 1, p95: 2, avg_rows_read: 10.26, avg_queries: 4 }]),
  );
  expect(await source("routes", 7)).toEqual({
    status: "ok",
    rows: [{ name: "/api/x", count: 3, p50_ms: 1, p95_ms: 2, avg_rows_read: 10.3, avg_queries: 4 }],
  });
});

it("turns a failed query into an unavailable report", async () => {
  const source = performanceSource(
    credentials,
    SINGLE_TENANT,
    async () => new Response("", { status: 500 }),
  );
  expect(await source("actions", 7)).toEqual({
    status: "unavailable",
    message: "Analytics returned HTTP 500.",
  });
});

it("needs both variables", () => {
  expect(analyticsCredentials({})).toBeNull();
  expect(analyticsCredentials({ CF_ACCOUNT_ID: "a" })).toBeNull();
  expect(analyticsCredentials({ CF_ACCOUNT_ID: "a", CF_ANALYTICS_TOKEN: "t" })).toEqual({
    accountId: "a",
    token: "t",
  });
  expect(performanceSourceFor({})).toBeUndefined();
});

it("filters by the tenant it was built for", async () => {
  const bodies: unknown[] = [];
  const source = performanceSource(credentials, asTenantKey("t-2"), async (_url, init) => {
    bodies.push(init.body);
    return new Response(JSON.stringify({ data: [] }));
  });
  await source("actions", 7);
  expect(String(bodies[0])).toContain("index1 = 't-2'");
});
