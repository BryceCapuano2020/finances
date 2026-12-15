import { expect, it } from "vitest";
import { call, readContext } from "../../../../test/mcp-read.ts";
import { TOOLS } from "../../registry.ts";
import { getPerformance } from "./performance.ts";
import { validateOutput } from "./testing.ts";

it("is registered as a read tool", () => {
  expect(TOOLS.find((t) => t.name === "get_performance")).toBe(getPerformance);
  expect(getPerformance.scope).toBe("ledger:read");
  expect(getPerformance.annotations.readOnlyHint).toBe(true);
});

it("says metrics are not configured when there is no source", async () => {
  const { data, isError } = await call(getPerformance, { kind: "actions" });
  expect(isError).toBeUndefined();
  expect(data).toMatchObject({ status: "not_configured", rows: [], days: 7 });
  expect(validateOutput(getPerformance, data)).toBeNull();
});

it("returns the rows from the source for the requested window", async () => {
  const seen: unknown[][] = [];
  const ctx = {
    ...readContext(),
    performance: async (...args: unknown[]) => {
      seen.push(args);
      return {
        status: "ok" as const,
        rows: [{ name: "review.next", count: 4, p50_ms: 1, p95_ms: 2 }],
      };
    },
  };
  const { data } = await call(getPerformance, { kind: "routes", days: 3 }, ctx);
  expect(seen).toEqual([["routes", 3]]);
  expect(data).toMatchObject({ status: "ok", days: 3, rows: [{ name: "review.next" }] });
  expect(validateOutput(getPerformance, data)).toBeNull();
});

it("reports an unavailable source without an error", async () => {
  const ctx = {
    ...readContext(),
    performance: async () => ({ status: "unavailable" as const, message: "down" }),
  };
  const { data, isError } = await call(getPerformance, { kind: "actions" }, ctx);
  expect(isError).toBeUndefined();
  expect(data).toMatchObject({ status: "unavailable", message: "down", rows: [] });
});

it("rejects a window over 30 days", async () => {
  const { isError } = await call(getPerformance, { kind: "actions", days: 31 });
  expect(isError).toBe(true);
});
