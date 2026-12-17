import { describe, expect, it } from "vitest";
import type { Snapshot } from "../domain.ts";
import { category, tx, withSnapshot } from "../insights/testkit.ts";
import { perSnapshot } from "./memo.ts";

const counting = () => {
  let calls = 0;
  const ids = perSnapshot((snapshot: Snapshot) => {
    calls += 1;
    return snapshot.transactions.map((t) => t.id);
  });
  return { ids, calls: () => calls };
};

const snapshot = () => withSnapshot({ transactions: [tx({ id: "a" })] });

describe("perSnapshot", () => {
  it("computes once for the same snapshot", () => {
    const { ids, calls } = counting();
    const s = snapshot();
    expect(ids(s)).toEqual(["a"]);
    expect(ids(s)).toBe(ids(s));
    expect(calls()).toBe(1);
  });

  it("reuses the result for a copy that keeps the same rows", () => {
    const { ids, calls } = counting();
    const s = snapshot();
    ids(s);
    ids({ ...s, budget: [] });
    expect(calls()).toBe(1);
  });

  it("recomputes when rows, categories or pairs change", () => {
    const { ids, calls } = counting();
    const s = snapshot();
    ids(s);
    expect(ids({ ...s, transactions: [tx({ id: "b" })] })).toEqual(["b"]);
    ids({ ...s, categories: [category({ id: "food" })] });
    ids({ ...s, transferPairs: [] });
    s.transactions.push(tx({ id: "c" }));
    expect(ids(s)).toEqual(["a", "c"]);
    expect(calls()).toBe(5);
  });

  it("freezes the shared result", () => {
    const { ids } = counting();
    expect(Object.isFrozen(ids(snapshot()))).toBe(true);
  });
});
