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

  it("counts transactions with generic names, redundant rules and uncategorized rows", () => {
    const same = { criteria: { merchant: { op: "eq" as const, value: "x" } }, actions: {} };
    const snapshot = withSnapshot({
      transactions: [
        tx({ id: "a", merchant: "Payment", categoryId: "c" }),
        tx({ id: "b", merchant: "payment", categoryId: "c" }),
        tx({ id: "c", merchant: "Shop" }),
        tx({ id: "d", merchant: "Shop", pending: true }),
      ],
      rules: [
        rule({ id: "r1", ...same }),
        rule({ id: "r2", ...same }),
        rule({ id: "r3", ...same }),
      ],
    });
    expect(chores(snapshot)).toEqual({ genericMerchants: 2, duplicateRules: 2, uncategorized: 1 });
  });
});
