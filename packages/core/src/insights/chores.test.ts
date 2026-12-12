import { describe, expect, it } from "vitest";
import { chores } from "./chores.ts";
import { emptySnapshot, rule, tx, withSnapshot } from "./testkit.ts";

describe("chores", () => {
  it("is all zero for an empty snapshot", () => {
    expect(chores(emptySnapshot())).toEqual({
      genericMerchants: 0,
      duplicateRules: 0,
      uncategorized: 0,
    });
  });

  it("skips generic rows a rule already categorized", () => {
    const snapshot = withSnapshot({
      transactions: [
        tx({ id: "a", merchant: "Subscription", categoryId: "c" }),
        tx({ id: "b", merchant: "Subscription", categoryId: "c" }),
        tx({ id: "c", merchant: "Subscription", categoryId: null }),
      ],
    });
    expect(chores(snapshot).genericMerchants).toBe(0);
  });

  it("counts transactions with generic names, redundant rules and uncategorized rows", () => {
    const same = { criteria: { merchant: { op: "eq" as const, value: "x" } }, actions: {} };
    const snapshot = withSnapshot({
      transactions: [
        tx({ id: "a", merchant: "Payment", categoryId: null }),
        tx({ id: "b", merchant: "payment", categoryId: null }),
        tx({ id: "c", merchant: "Shop" }),
        tx({ id: "d", merchant: "Shop", pending: true }),
      ],
      rules: [
        rule({ id: "r1", ...same }),
        rule({ id: "r2", ...same }),
        rule({ id: "r3", ...same }),
      ],
    });
    expect(chores(snapshot)).toEqual({ genericMerchants: 2, duplicateRules: 2, uncategorized: 3 });
  });
});
