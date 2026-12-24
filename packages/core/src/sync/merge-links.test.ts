import { describe, expect, it } from "vitest";
import { emptySteps } from "./carry.ts";
import { type LinkRow, relinkMerged } from "./merge-links.ts";

const payback = (id: string, chargeId: string, paybackId: string): LinkRow => ({
  table: "payback_links",
  row: { id, charge_id: chargeId, payback_id: paybackId, confirmed: 1, dismissed: 0 },
});

const rivals = [payback("l2", "dinner", "copy-b"), payback("l1", "lunch", "copy-a")];
const renamed = new Map([
  ["copy-a", "kept"],
  ["copy-b", "kept"],
]);

describe("rival links after a merge", () => {
  it.each([
    ["as loaded", rivals],
    ["reversed", [...rivals].reverse()],
  ])("keep the one with the lowest id, %s", (_, links) => {
    const steps = emptySteps();
    relinkMerged(renamed, links, new Map(), steps);
    expect(steps.relink.map((op) => [op.kind, "key" in op && op.key.id]).sort()).toEqual([
      ["delete", "l2"],
      ["update", "l1"],
    ]);
  });
});
