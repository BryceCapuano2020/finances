import { demoSnapshot, type Snapshot, type Transaction } from "@finances/core";
import { describe, expect, it } from "vitest";
import { onScreen } from "./listed.ts";

const base = demoSnapshot();
const template = base.transactions[0] as Transaction;
const snapshot: Snapshot = {
  ...base,
  categories: [
    { ...(base.categories[0] as Snapshot["categories"][number]), id: "spent", kind: "expense" },
    { ...(base.categories[0] as Snapshot["categories"][number]), id: "moved", kind: "transfer" },
  ],
};
const split = (id: string, categoryId: string, parts: string[]): Transaction => ({
  ...template,
  id,
  categoryId,
  amountCents: -1_000,
  splits: parts.map((part) => ({ categoryId: part, amountCents: -500 })),
});

describe("onScreen with a direction", () => {
  it("judges a split row by its parts", () => {
    const rows = [
      split("kept", "moved", ["spent", "moved"]),
      split("gone", "spent", ["moved", "moved"]),
    ];
    expect(onScreen(snapshot, rows, "out").map((t) => t.id)).toEqual(["kept"]);
  });
});
