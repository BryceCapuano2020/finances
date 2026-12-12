import { describe, expect, it } from "vitest";
import { duplicateRuleGroups } from "./duplicate-rules.ts";
import { emptySnapshot, rule, withSnapshot } from "./testkit.ts";

const coffee = (id: string, value = "Coffee Co") =>
  rule({
    id,
    criteria: { merchant: { op: "eq", value } },
    actions: { setCategoryId: "cafe", addTags: ["a", "b"] },
  });

describe("duplicateRuleGroups", () => {
  it("returns nothing for an empty snapshot", () => {
    expect(duplicateRuleGroups(emptySnapshot())).toEqual([]);
  });

  it("groups identical rules by sorted id", () => {
    expect(duplicateRuleGroups(withSnapshot({ rules: [coffee("r2"), coffee("r1")] }))).toEqual([
      ["r1", "r2"],
    ]);
  });

  it("ignores case and whitespace", () => {
    const rules = [coffee("r1"), coffee("r2", "  coffee   CO ")];
    expect(duplicateRuleGroups(withSnapshot({ rules }))).toHaveLength(1);
  });

  it("ignores tag order", () => {
    const other = coffee("r2");
    other.actions = { setCategoryId: "cafe", addTags: ["b", "a"] };
    expect(duplicateRuleGroups(withSnapshot({ rules: [coffee("r1"), other] }))).toHaveLength(1);
  });

  it("does not flag rules with different actions", () => {
    const other = coffee("r2");
    other.actions = { setCategoryId: "food" };
    expect(duplicateRuleGroups(withSnapshot({ rules: [coffee("r1"), other] }))).toEqual([]);
  });

  it("does not flag rules with different criteria", () => {
    expect(
      duplicateRuleGroups(withSnapshot({ rules: [coffee("r1"), coffee("r2", "Tea Co")] })),
    ).toEqual([]);
  });

  it("reports each group once", () => {
    const rules = [
      coffee("r1"),
      coffee("r2"),
      coffee("r3"),
      coffee("t1", "Tea"),
      coffee("t2", "Tea"),
    ];
    expect(duplicateRuleGroups(withSnapshot({ rules }))).toHaveLength(2);
  });
});
