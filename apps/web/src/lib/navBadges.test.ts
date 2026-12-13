import type { Rule, Snapshot, Transaction } from "@finances/core";
import { describe, expect, it } from "vitest";
import { navBadges } from "./navBadges.ts";

const tx = (id: string, merchant: string) =>
  ({
    id,
    merchant,
    accountId: "a",
    amountCents: -100,
    date: "2030-01-01",
    rawDescription: "",
  }) as Transaction;
const rule = (id: string, value: string, category: string): Rule => ({
  id,
  criteria: { merchant: { op: "eq", value } },
  actions: { setCategoryId: category },
});
const snap = (rules: Rule[]) =>
  ({ rules, transactions: [tx("t1", "Cafe"), tx("t2", "Shop")] }) as unknown as Snapshot;

describe("navBadges", () => {
  it("counts duplicate and blocked rules", () => {
    const rules = [
      rule("r1", "Cafe", "c1"),
      rule("r2", "Cafe", "c1"),
      rule("r3", "Cafe", "c2"),
      rule("r4", "Shop", "c1"),
    ];
    expect(navBadges(snap(rules))).toEqual({ "/settings/rules": 2 });
  });

  it("does not count unused rules and shows nothing at zero", () => {
    expect(navBadges(snap([rule("r1", "Cafe", "c1"), rule("r2", "Nowhere", "c1")]))).toEqual({});
  });
});
