import { describe, expect, it } from "vitest";
import { rule, tx } from "../insights/testkit.ts";
import { categoryRuleId } from "./source.ts";

const coffee = rule({
  id: "coffee",
  criteria: { merchant: { op: "contains", value: "coffee" } },
  actions: { setCategoryId: "dining" },
});
const tagOnly = rule({
  id: "tags",
  criteria: { merchant: { op: "contains", value: "coffee" } },
  actions: { addTags: ["t"] },
});

describe("categoryRuleId", () => {
  it("names the first matching rule that set the category", () => {
    const t = tx({ id: "t", merchant: "Coffee Co", categoryId: "dining" });
    expect(categoryRuleId([tagOnly, coffee], t)).toBe("coffee");
  });

  it("is null when the user chose the category", () => {
    const t = tx({ id: "t", merchant: "Coffee Co", categoryId: "dining", categoryFromUser: true });
    expect(categoryRuleId([coffee], t)).toBeNull();
  });

  it("is null when the category differs from the rule's", () => {
    const t = tx({ id: "t", merchant: "Coffee Co", categoryId: "other" });
    expect(categoryRuleId([coffee], t)).toBeNull();
  });

  it("is null when no rule matches", () => {
    expect(
      categoryRuleId([coffee], tx({ id: "t", merchant: "Tea", categoryId: "dining" })),
    ).toBeNull();
  });
});
