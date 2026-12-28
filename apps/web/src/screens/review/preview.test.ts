import { DEMO_TODAY, demoSnapshot, flexibleShownCents, monthOf } from "@finances/core";
import { describe, expect, it } from "vitest";
import { type ReviewTransaction, reviewQueue } from "./contract.ts";
import { linkFor, patchFor, spentPreview } from "./preview.ts";

const snapshot = demoSnapshot() as never;
const queue = reviewQueue(snapshot);
const item = queue.find((i) => i.kind === "review" && i.transaction.categoryId)!;
const tx = item.transaction as ReviewTransaction;

describe("patchFor", () => {
  it("maps each command to the patch the action applies", () => {
    expect(patchFor({ type: "exclude" }, item, tx)).toEqual({
      countAsSpending: false,
      reviewed: true,
    });
    expect(patchFor({ type: "confirm" }, item, tx)).toEqual({ reviewed: true });
    expect(patchFor({ type: "rule" }, item, tx)).toEqual({
      categoryId: tx.categoryId,
      reviewed: true,
    });
    expect(patchFor({ type: "next" }, item, tx)).toBeNull();
  });
});

describe("spentPreview", () => {
  it("starts from the flexible figure Budget shows", () => {
    const { from } = spentPreview(snapshot, DEMO_TODAY, tx, { reviewed: true });
    expect(from).toBe(flexibleShownCents(snapshot, monthOf(DEMO_TODAY)));
  });

  it("drops a counted charge when it is excluded", () => {
    const counted = queue
      .map((i) => i.transaction as ReviewTransaction)
      .find(
        (t) =>
          t.amountCents < 0 &&
          spentPreview(snapshot, DEMO_TODAY, t, { countAsSpending: false }).to !==
            spentPreview(snapshot, DEMO_TODAY, t, { reviewed: true }).to,
      );
    expect(counted).toBeDefined();
    const { from, to } = spentPreview(snapshot, DEMO_TODAY, counted!, {
      countAsSpending: false,
    });
    expect(to).toBeLessThan(from);
  });
});

describe("a payback item", () => {
  const payback = queue.find((i) => i.kind === "payback")!;
  const credit = payback.transaction as ReviewTransaction;

  it("confirms with one key and marks the credit reviewed", () => {
    expect(payback.match?.chargeId).toBe("t-dinner");
    expect(patchFor({ type: "payback" }, payback, credit)).toEqual({ reviewed: true });
    expect(patchFor({ type: "payback" }, item, tx)).toBeNull();
  });

  it("previews the linked charge netting against spent", () => {
    const link = linkFor({ type: "payback" }, payback);
    const none = spentPreview(snapshot, DEMO_TODAY, credit, { reviewed: true });
    const linked = spentPreview(snapshot, DEMO_TODAY, credit, { reviewed: true }, link);
    expect(linked.from).toBe(none.from);
    expect(linked.to).not.toBe(none.to);
  });
});
