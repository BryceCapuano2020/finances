import { reviewQueue } from "@finances/core";
import { describe, expect, it } from "vitest";
import { demoSnapshot } from "../fixtures.ts";
import { needsReviewCount } from "./reviewCount.ts";

describe("needsReviewCount", () => {
  it("skips pending rows and payback suggestions", () => {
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
    const count = needsReviewCount(snapshot);
    expect(count).toBe(reviewQueue(snapshot).filter((i) => i.kind !== "payback").length);
    expect(count).toBeLessThan(unreviewed);
  });
});
