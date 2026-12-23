import { DEMO_TODAY, demoSnapshot, reviewQueue } from "@finances/core";
import { expect, it } from "vitest";
import { validateOutput } from "../../../../test/mcp/validate-output.ts";
import { call } from "../../../../test/mcp-read.ts";
import { getReviewQueue } from "./review.ts";

type Item = {
  transaction_id: string;
  reason: string;
  suggestions: { category_id: string; name: string }[];
};
const items = (data: Record<string, unknown>) => data.rows as Item[];

it("returns the queue the Review screen walks, in order", async () => {
  const { data } = await call(getReviewQueue, { limit: 200 });
  const queue = reviewQueue({ ...demoSnapshot(), asOf: DEMO_TODAY });
  expect(queue.length).toBeGreaterThan(0);
  expect(data.total).toBe(queue.length);
  expect(items(data).map((i) => i.transaction_id)).toEqual(queue.map((q) => q.transaction.id));
  expect(items(data)[0]?.reason).toBe(queue[0]?.kind);
  expect(items(data)[0]?.suggestions.map((s) => s.category_id)).toEqual(queue[0]?.suggestions);
  expect(validateOutput(getReviewQueue, data)).toBeNull();
});

it("pages the queue", async () => {
  const first = await call(getReviewQueue, { limit: 2 });
  expect(items(first.data)).toHaveLength(2);
  const second = await call(getReviewQueue, { limit: 2, cursor: first.data.next_cursor });
  expect(items(second.data)[0]?.transaction_id).not.toBe(items(first.data)[0]?.transaction_id);
});

it("names the transaction a confirmed payback is linked to", async () => {
  const { data } = await call(getReviewQueue, { limit: 200 });
  const linked = (data.rows as { payback_match?: { other_id: string } }[]).filter(
    (r) => r.payback_match,
  );
  for (const r of linked) expect(r.payback_match?.other_id).toBeTruthy();
});

it("names the charge a payback item likely covered", async () => {
  const { data } = await call(getReviewQueue, { limit: 200 });
  const dana = (
    data.rows as {
      transaction_id: string;
      reason: string;
      payback_suggestion?: { charge_id: string };
    }[]
  ).find((r) => r.transaction_id === "t-dana");
  expect(dana?.reason).toBe("payback");
  expect(dana?.payback_suggestion?.charge_id).toBe("t-dinner");
});

it("keeps only items dated in the month and counts them", async () => {
  const all = await call(getReviewQueue, { limit: 200 });
  const month = items(all.data)
    .map((i) => (i as unknown as { date: string }).date.slice(0, 7))
    .find(Boolean) as string;
  const { data } = await call(getReviewQueue, { month, limit: 200 });
  const dated = data.rows as { date: string }[];
  expect(dated.length).toBeGreaterThan(0);
  expect(dated.every((r) => r.date.startsWith(month))).toBe(true);
  expect(data.total).toBe(dated.length);
  expect(data.total).toBe(
    reviewQueue({ ...demoSnapshot(), asOf: DEMO_TODAY }).filter((i) =>
      i.transaction.date.startsWith(month),
    ).length,
  );
  expect(validateOutput(getReviewQueue, data)).toBeNull();
});

it("returns nothing for a month with no items", async () => {
  const { data } = await call(getReviewQueue, { month: "2001-01" });
  expect(data).toMatchObject({ total: 0, rows: [] });
});
