import { demoSnapshot } from "@finances/core";
import { expect, test } from "@playwright/test";
import { openLive, respond } from "./liveApi.ts";

/** A household whose only row is one $230 refund: no history, plan or bills. */
const refundOnly = () => {
  const snapshot = demoSnapshot();
  const refund = snapshot.transactions.find((t) => t.categoryId === "restaurants");
  if (!refund) throw new Error("the demo has a restaurant charge");
  const date = `${snapshot.asOf.slice(0, 7)}-02`;
  snapshot.transactions = [{ ...refund, id: "refund", date, amountCents: 23_000, pending: false }];
  snapshot.paybackLinks = [];
  snapshot.budget = [];
  snapshot.recurring = [];
  return snapshot;
};

test("a month of only refunds draws a spending chart with its axis below zero", async ({
  page,
}) => {
  const snapshot = refundOnly();
  await openLive(
    page,
    "/spending",
    {
      "GET /api/snapshot": respond(200, snapshot),
      "GET /api/transactions": respond(200, snapshot.transactions),
    },
    "shifted",
  );
  const ticks = page.locator(".spend-ytick");
  await expect(ticks.filter({ hasText: "+$200" })).toBeVisible();
  const boxes = await Promise.all((await ticks.all()).map((t) => t.boundingBox()));
  const tops = boxes.map((b) => b?.y ?? 0).sort((a, b) => a - b);
  for (let i = 1; i < tops.length; i += 1)
    expect((tops[i] ?? 0) - (tops[i - 1] ?? 0)).toBeGreaterThan(20);
});
