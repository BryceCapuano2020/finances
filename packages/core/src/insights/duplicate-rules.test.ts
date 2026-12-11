import { describe, expect, it } from "vitest";
import { duplicateRules } from "./duplicate-rules.ts";
import { emptySnapshot, rule, withSnapshot } from "./testkit.ts";

const coffee = (id: string, value = "Coffee Co") =>
  rule({
    id,
    criteria: { merchant: { op: "eq", value } },
    actions: { setCategoryId: "cafe", addTags: ["a", "b"] },
  });

describe("duplicateRules", () => {
  it("returns nothing for an empty snapshot", () => {
    expect(duplicateRules(emptySnapshot())).toEqual([]);
  });

  it("flags identical rules", () => {
    const [insight] = duplicateRules(withSnapshot({ rules: [coffee("r2"), coffee("r1")] }));
    expect(insight?.key).toBe("data_hygiene:duplicate_rules:r1");
    expect(insight?.kind).toBe("data_hygiene");
    expect(insight?.severity).toBe("warn");
    expect(insight?.title).toContain("2");
    expect(insight?.subjectIds).toEqual(["r1", "r2"]);
    expect(insight?.figures).toEqual([{ label: "Copies", value: "2" }]);
  });

  it("ignores case and whitespace", () => {
    const rules = [coffee("r1"), coffee("r2", "  coffee   CO ")];
    expect(duplicateRules(withSnapshot({ rules }))).toHaveLength(1);
  });

  it("ignores tag order", () => {
    const other = coffee("r2");
    other.actions = { setCategoryId: "cafe", addTags: ["b", "a"] };
    expect(duplicateRules(withSnapshot({ rules: [coffee("r1"), other] }))).toHaveLength(1);
  });

  it("does not flag rules with different actions", () => {
    const other = coffee("r2");
    other.actions = { setCategoryId: "food" };
    expect(duplicateRules(withSnapshot({ rules: [coffee("r1"), other] }))).toEqual([]);
  });

  it("does not flag rules with different criteria", () => {
    expect(duplicateRules(withSnapshot({ rules: [coffee("r1"), coffee("r2", "Tea Co")] }))).toEqual(
      [],
    );
  });

  it("reports each group once", () => {
    const rules = [
      coffee("r1"),
      coffee("r2"),
      coffee("r3"),
      coffee("t1", "Tea"),
      coffee("t2", "Tea"),
    ];
    expect(duplicateRules(withSnapshot({ rules }))).toHaveLength(2);
  });
});
