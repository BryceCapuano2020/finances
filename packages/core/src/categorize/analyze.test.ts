import { describe, expect, it } from "vitest";
import type { RuleCriteria } from "../domain.ts";
import { rule, tx } from "../insights/testkit.ts";
import { analyzeRules } from "./analyze.ts";

const byMerchant = (id: string, value: string, op: "eq" | "contains" = "eq") =>
  rule({ id, criteria: { merchant: { op, value } }, actions: { setCategoryId: "c" } });

const txs = [
  tx({ id: "t1", merchant: "Corner Cafe", date: "2030-03-02", amountCents: -500 }),
  tx({ id: "t2", merchant: "Corner Cafe", date: "2030-03-09", amountCents: -700 }),
  tx({ id: "t3", merchant: "Ride Co", date: "2030-03-05", amountCents: -2300, accountId: "a2" }),
];

const only = (rules: ReturnType<typeof byMerchant>[], over = txs) => analyzeRules(rules, over);

describe("analyzeRules", () => {
  it("counts matches", () => {
    const [cafe] = only([byMerchant("r1", "Corner Cafe")]);
    expect(cafe?.matchIds.sort()).toEqual(["t1", "t2"]);
  });

  it("gives a rule with no matching transaction zero matches", () => {
    const [none] = only([byMerchant("r1", "Nowhere")]);
    expect(none).toMatchObject({ matchIds: [], unused: true });
  });

  it("matches merchant contains", () => {
    const [stats] = only([byMerchant("r1", "cafe", "contains")]);
    expect(stats?.matchIds).toHaveLength(2);
  });

  it("matches an amount range", () => {
    const criteria: RuleCriteria = { amount: { op: "between", cents: 600, toCents: 3000 } };
    const [stats] = only([rule({ id: "r1", criteria })]);
    expect(stats?.matchIds.sort()).toEqual(["t2", "t3"]);
  });

  it("matches an account", () => {
    const [stats] = only([rule({ id: "r1", criteria: { accountIds: ["a2"] } })]);
    expect(stats?.matchIds).toEqual(["t3"]);
  });

  it("gives each transaction to the first rule that matches it", () => {
    const [first, second] = only([
      byMerchant("r1", "Corner Cafe"),
      byMerchant("r2", "cafe", "contains"),
    ]);
    expect(first?.matchIds).toHaveLength(2);
    expect(second?.matchIds).toEqual([]);
  });

  it("flags a rule as blocked when an earlier rule catches everything it would", () => {
    const [, second] = only([
      byMerchant("r1", "cafe", "contains"),
      byMerchant("r2", "Corner Cafe"),
    ]);
    expect(second).toMatchObject({ matchIds: [], unused: false, blockedBy: "r1" });
  });

  it("does not flag a rule that still wins some transactions", () => {
    const [, second] = only([byMerchant("r1", "Corner Cafe"), byMerchant("r2", "o", "contains")]);
    expect(second?.matchIds).toEqual(["t3"]);
    expect(second?.blockedBy).toBeNull();
  });

  it("flags a later identical rule as a duplicate, not as blocked", () => {
    const [first, second] = only([
      byMerchant("r1", "Corner Cafe"),
      byMerchant("r2", " corner  CAFE "),
    ]);
    expect(first?.duplicateOf).toBeNull();
    expect(second).toMatchObject({ duplicateOf: "r1", blockedBy: null });
  });

  it("counts a duplicate of an unused rule as a duplicate", () => {
    const [, second] = only([byMerchant("r1", "Nowhere"), byMerchant("r2", "Nowhere")]);
    expect(second).toMatchObject({ duplicateOf: "r1", unused: true });
  });

  it("returns one entry per rule in order", () => {
    expect(only([byMerchant("a", "x"), byMerchant("b", "y")]).map((s) => s.id)).toEqual(["a", "b"]);
  });

  it("counts a pending charge and its posted copy, as saving the rule updates both", () => {
    const base = { merchant: "Corner Cafe", date: "2030-03-02", amountCents: -500 };
    const twins = [
      tx({ id: "pending", pending: true, ...base }),
      tx({ id: "posted", pending: false, ...base }),
      tx({ id: "other", pending: true, ...base, amountCents: -600 }),
    ];
    const [stats] = analyzeRules([byMerchant("r1", "Corner Cafe")], twins);
    expect(stats?.matchIds.sort()).toEqual(["other", "pending", "posted"]);
  });

  it("does not count a transaction the user categorized by hand", () => {
    const hand = [
      tx({ id: "auto", merchant: "Corner Cafe" }),
      tx({ id: "hand", merchant: "Corner Cafe", categoryFromUser: true }),
    ];
    const [stats] = analyzeRules([byMerchant("r1", "Corner Cafe")], hand);
    expect(stats?.matchIds).toEqual(["auto"]);
  });

  it("lets a later rule win the actions an earlier rule leaves alone", () => {
    const rename = rule({
      id: "r1",
      criteria: { merchant: { op: "eq", value: "Corner Cafe" } },
      actions: { setMerchant: "Cafe" },
    });
    const [first, second] = only([rename, byMerchant("r2", "Corner Cafe")]);
    expect(first?.matchIds).toHaveLength(2);
    expect(second).toMatchObject({ matchIds: ["t1", "t2"], blockedBy: null });
  });

  it("blocks a rule whose category and tags are already taken", () => {
    const tagged = (id: string) =>
      rule({
        id,
        criteria: { merchant: { op: "eq", value: "Corner Cafe" } },
        actions: { setCategoryId: "c", addTags: ["work"] },
      });
    const [, second] = only([tagged("r1"), tagged("r2")]);
    expect(second?.matchIds).toEqual([]);
  });

  it("keeps a rule that adds a tag the earlier rule did not", () => {
    const [, second] = only([
      byMerchant("r1", "Corner Cafe"),
      rule({
        id: "r2",
        criteria: { merchant: { op: "eq", value: "Corner Cafe" } },
        actions: { setCategoryId: "c", addTags: ["work"] },
      }),
    ]);
    expect(second?.matchIds).toHaveLength(2);
  });

  it("counts a tag the row already has as supplied", () => {
    const [first, second] = only(
      [
        byMerchant("r1", "Corner Cafe"),
        rule({
          id: "r2",
          criteria: { merchant: { op: "eq", value: "Corner Cafe" } },
          actions: { setCategoryId: "c", addTags: ["work"] },
        }),
      ],
      [tx({ id: "t1", merchant: "Corner Cafe", tagIds: ["work"] })],
    );
    expect(first?.matchIds).toEqual(["t1"]);
    expect(second).toMatchObject({ matchIds: ["t1"], blockedBy: null });
  });
});
