import {
  budgetRows,
  DEMO_TODAY,
  demoSnapshot,
  goalProgress,
  planView,
  savingsProgress,
  sinkingFunds,
} from "@finances/core";
import { expect, it } from "vitest";
import { call } from "../../../../test/mcp-read.ts";
import { getPlan } from "./plan.ts";
import { validateOutput } from "./testing.ts";

const snapshot = { ...demoSnapshot(), asOf: DEMO_TODAY };

it("returns the Plan screen's lines", async () => {
  const { data } = await call(getPlan, { month: "2030-12", response_format: "detailed" });
  const expected = planView(snapshot, "2030-12", {
    whole: false,
    showUnused: false,
  }).sections.flatMap((s) => s.rows);
  const lines = data.lines as { category_id: string; drift_cents?: number | null }[];
  expect(lines.map((l) => l.category_id)).toEqual(expected.map((r) => r.id));
  const drifts = new Map(
    budgetRows(snapshot, "2030-12", DEMO_TODAY).map((r) => [r.categoryId, r.driftCents]),
  );
  for (const l of lines) expect(l.drift_cents).toBe(drifts.get(l.category_id) ?? null);
  expect(validateOutput(getPlan, data)).toBeNull();
});

it("returns the savings target and progress", async () => {
  const { data } = await call(getPlan, { month: "2030-12" });
  const progress = savingsProgress(
    snapshot,
    "2030-12",
    snapshot.budgetSettings ?? { savingsTargetCents: 0, offCategoryIds: [], sinkingFunds: [] },
  );
  expect(data.savings).toEqual({
    target_cents: progress.targetCents,
    saved_cents: progress.savedCents,
    income_cents: progress.incomeCents,
    rate: progress.rate,
  });
});

it("returns sinking funds and goal progress", async () => {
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
  const goal = snapshot.goals[0];
  if (!goal) throw new Error("demo has goals");
  const progress = goalProgress(goal, snapshot.accounts, DEMO_TODAY);
  expect((data.goals as { id: string }[]).find((g) => g.id === goal.id)).toMatchObject({
    target_cents: goal.targetCents,
    saved_cents: progress.savedCents,
    projected_month: progress.projectedMonth,
    late: progress.late,
  });
});
