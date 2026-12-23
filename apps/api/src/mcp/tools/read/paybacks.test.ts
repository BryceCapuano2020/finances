import { DEMO_TODAY, demoSnapshot, monthOf, unpairedPaybacks } from "@finances/core";
import { expect, it } from "vitest";
import { validateOutput } from "../../../../test/mcp/validate-output.ts";
import { call } from "../../../../test/mcp-read.ts";
import { getPaybacks } from "./paybacks.ts";
import { getReviewQueue } from "./review.ts";

type Row = {
  transaction_id: string;
  amount_cents: number;
  person: string | null;
  suggestion: { charge_id: string; date: string; merchant: string; amount_cents: number } | null;
};
const rows = (data: Record<string, unknown>) => data.rows as Row[];

const MONTH = monthOf(DEMO_TODAY);

it("returns the unpaired person payments of the month the core function finds", async () => {
  const { data } = await call(getPaybacks, { month: MONTH, limit: 200 });
  const expected = unpairedPaybacks({ ...demoSnapshot(), asOf: DEMO_TODAY }, MONTH);
  expect(rows(data).map((r) => r.transaction_id)).toEqual(expected.map((u) => u.transaction.id));
  expect(data.total).toBe(expected.length);
  expect(rows(data).every((r) => r.amount_cents > 0)).toBe(true);
  expect(validateOutput(getPaybacks, data)).toBeNull();
});

it("defaults to the current month and pages", async () => {
  const all = await call(getPaybacks, { limit: 200 });
  expect(all.data.month).toBe(MONTH);
  const first = await call(getPaybacks, { limit: 1 });
  expect(rows(first.data)).toHaveLength(Math.min(1, rows(all.data).length));
});

it("names the same charge as the review queue for a row in both", async () => {
  const queue = await call(getReviewQueue, { limit: 200 });
  const suggested = (
    queue.data.rows as { transaction_id: string; payback_suggestion?: { charge_id: string } }[]
  ).filter((r) => r.payback_suggestion);
  const { data } = await call(getPaybacks, { month: MONTH, limit: 200 });
  const shared = suggested.filter((r) =>
    rows(data).some((p) => p.transaction_id === r.transaction_id),
  );
  for (const r of shared)
    expect(
      rows(data).find((p) => p.transaction_id === r.transaction_id)?.suggestion?.charge_id,
    ).toBe(r.payback_suggestion?.charge_id);
});
