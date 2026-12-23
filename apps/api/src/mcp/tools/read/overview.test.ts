import {
  DEMO_TODAY,
  demoSnapshot,
  headlineFigures,
  historyStart,
  reviewQueue,
} from "@finances/core";
import { expect, it } from "vitest";
import { validateOutput } from "../../../../test/mcp/validate-output.ts";
import { call, readContext } from "../../../../test/mcp-read.ts";
import { getOverview } from "./overview.ts";

it("returns the headline figures the screens show", async () => {
  const { data } = await call(getOverview, {});
  const core = headlineFigures(
    { ...demoSnapshot(), asOf: DEMO_TODAY },
    DEMO_TODAY,
    historyStart(DEMO_TODAY),
  );
  expect(data).toMatchObject({
    currency: "USD",
    month: "2026-12",
    flexible_spent_cents: core.spentCents,
    usual_cents: core.usualCents,
    drift_cents: core.spentCents - core.usualCents,
    projected_month_end_cents: core.projectedCents,
    bills_paid_cents: core.billsPaidCents,
    net_worth_cents: core.netWorthCents,
    saved_cents: core.savedCents,
    review_count: reviewQueue(demoSnapshot()).length,
  });
});

it("names the flexible spending figure and says what it leaves out", () => {
  const field = getOverview.output.flexible_spent_cents;
  expect(field?.description).toContain("fixed bills");
  expect(field?.description).toContain("uncategorized");
  expect(getOverview.output).not.toHaveProperty("spent_cents");
});

it("lists open insights and sync health", async () => {
  const { data } = await call(getOverview, {});
  expect(data.insights).toEqual([{ key: "drift-1", title: "Dining out is high" }]);
  expect(data.sync).toEqual([
    { source: "plaid", ok: true, last_ok_at: "2026-12-10T08:00:00Z", age_hours: 6 },
  ]);
});

it("adds detail when asked", async () => {
  const { data } = await call(getOverview, { response_format: "detailed" });
  expect(data.insights).toEqual([
    {
      key: "drift-1",
      title: "Dining out is high",
      detail: "Restaurants are over the usual.",
      severity: "warn",
      kind: "budget_drift",
    },
  ]);
});

it("matches its output schema", async () => {
  expect(validateOutput(getOverview, (await call(getOverview, {})).data)).toBeNull();
  expect(
    validateOutput(getOverview, (await call(getOverview, { response_format: "detailed" })).data),
  ).toBeNull();
});

it("refuses unknown arguments with a fix", async () => {
  const result = await call(getOverview, { month: "2026-11" }, readContext());
  expect(result.isError).toBe(true);
  expect(result.data).toMatchObject({
    error: { code: "invalid_input", message: "month is not a known argument" },
  });
});
