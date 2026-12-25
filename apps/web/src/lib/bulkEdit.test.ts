import { describe, expect, it } from "vitest";
import { type BulkChange, bulkEdits } from "./bulkEdit.ts";
import type { Transaction } from "./merchant.ts";

const row = (id: string, extra: Partial<Transaction> = {}) =>
  ({ id, categoryId: "old", reviewed: false, ...extra }) as Transaction;

const rows = [
  row("plain"),
  row("split", { splits: [{ categoryId: "a", amountCents: -100 }] }),
  row("kept", { categoryId: null, categoryFromUser: true, reviewed: true, tagIds: ["t2"] }),
];

const run = (change: BulkChange) => bulkEdits(rows, change);

describe("one edit on several rows", () => {
  it("moves every row but the split one and remembers each old category", () => {
    const { ids, forward, back } = run({ categoryId: "new" });
    expect(ids).toEqual(["plain", "split", "kept"]);
    expect(forward).toEqual([
      { id: "plain", patch: { categoryId: "new", categoryFromUser: true } },
      { id: "kept", patch: { categoryId: "new", categoryFromUser: true } },
    ]);
    expect(back).toEqual([
      { id: "plain", patch: { categoryId: "old", categoryFromUser: false } },
      { id: "kept", patch: { categoryId: null, categoryFromUser: true } },
    ]);
  });

  it("adds a tag beside the tags a row has", () => {
    const { forward, back } = run({ tagId: "t1" });
    expect(forward.map((e) => e.patch.tagIds)).toEqual([["t1"], ["t1"], ["t1", "t2"]]);
    expect(back.map((e) => e.patch.tagIds)).toEqual([[], [], ["t2"]]);
  });

  it("marks rows reviewed and puts each mark back as it was", () => {
    const { forward, back } = run({ reviewed: true });
    expect(forward.map((e) => e.patch.reviewed)).toEqual([true, true, true]);
    expect(back.map((e) => e.patch.reviewed)).toEqual([false, false, true]);
  });

  it("sends one request body for all of them", () => {
    expect(run({ categoryId: "new" }).body).toEqual({
      ids: ["plain", "split", "kept"],
      set: { categoryId: "new" },
    });
    expect(run({ tagId: "t1" }).body).toEqual({
      ids: ["plain", "split", "kept"],
      set: {},
      addTags: ["t1"],
    });
  });
});
