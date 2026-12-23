import {
  DEMO_TODAY,
  demoSnapshot,
  planView,
  savingsProgress,
  sinkingFunds,
  usualByCategory,
} from "@finances/core";
import { expect, it } from "vitest";
import { validateOutput } from "../../../../test/mcp/validate-output.ts";
import { call } from "../../../../test/mcp-read.ts";
import { getPlan } from "./plan.ts";

const snapshot = { ...demoSnapshot(), asOf: DEMO_TODAY };

it("returns the Plan screen's lines", async () => {
  const { data } = await call(getPlan, { month: "2026-12" });
  const expected = planView(snapshot, "2026-12", {
    whole: false,
    showUnused: false,
  }).sections.flatMap((s) => s.rows);
  const lines = data.lines as { category_id: string; drift_cents?: number | null }[];
  expect(lines.map((l) => l.category_id)).toEqual(expected.map((r) => r.id));
  const drifts = new Map(
    usualByCategory(snapshot, "2026-12-01", "2026-12-31", DEMO_TODAY).map((r) => [
      r.categoryId,
      r.driftCents,
    ]),
  );
  for (const l of lines) expect(l.drift_cents).toBe(drifts.get(l.category_id) ?? null);
  expect(validateOutput(getPlan, data)).toBeNull();
});

it("returns the savings target and progress", async () => {
  const { data } = await call(getPlan, { month: "2026-12" });
  const progress = savingsProgress(
    snapshot,
    "2026-12",
    snapshot.budgetSettings ?? { savingsTargetCents: 0, offCategoryIds: [], sinkingFunds: [] },
  );
  expect(data.savings).toEqual({
    target_cents: progress.targetCents,
    saved_cents: progress.savedCents,
    income_cents: progress.incomeCents,
    // The Cash flow headline's rate, to the whole percent.
    rate: 0.13,
  });
});

it("returns sinking funds", async () => {
  const { data } = await call(getPlan, {});
  const funds = sinkingFunds(
    snapshot,
    DEMO_TODAY,
    snapshot.budgetSettings ?? { savingsTargetCents: 0, offCategoryIds: [], sinkingFunds: [] },
  );
  expect(data.sinking_funds).toEqual(
    funds.map((f) => ({
      category_id: f.categoryId,
      target_cents: f.targetCents,
      saved_cents: f.savedCents,
      next_due_date: f.nextDueDate,
      monthly_set_aside_cents: f.monthlySetAsideCents,
    })),
  );
});

it("returns no goals", async () => {
  const { data } = await call(getPlan, {});
  expect(data).not.toHaveProperty("goals");
});
