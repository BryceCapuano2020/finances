import { reviewQueue } from "@finances/core";
import { describe, expect, it } from "vitest";
import { demoSnapshot } from "../fixtures.ts";
import { brandSnapshot } from "./merchant.ts";
import { needsReviewCount, reviewQueueOf } from "./reviewCount.ts";

describe("needsReviewCount", () => {
  it("counts the Review queue and skips pending rows", () => {
    const base = demoSnapshot();
    const template = base.transactions[0];
    if (!template) throw new Error("fixture has no transactions");
    const pending = Array.from({ length: 3 }, (_, i) => ({
      ...template,
      id: `pending-${i}`,
      pending: true,
      reviewed: false,
    }));
    const snapshot = { ...base, transactions: [...base.transactions, ...pending] };
    const unreviewed = snapshot.transactions.filter((t) => !t.reviewed).length;
    const count = needsReviewCount(brandSnapshot(snapshot));
    expect(count).toBe(reviewQueue(snapshot).length);
    expect(count).toBeLessThan(unreviewed);
  });
});

describe("reviewQueueOf", () => {
  it("builds the queue once per snapshot", () => {
    const snapshot = brandSnapshot(demoSnapshot());
    expect(reviewQueueOf(snapshot)).toBe(reviewQueueOf(snapshot));
  });
  it("builds a new queue for a changed snapshot", () => {
    const snapshot = brandSnapshot(demoSnapshot());
    const changed = { ...snapshot, transactions: snapshot.transactions.slice(1) };
    expect(reviewQueueOf(changed)).not.toBe(reviewQueueOf(snapshot));
  });
});
