import type { Category } from "@finances/core";
import { describe, expect, it } from "vitest";
import {
  countTransactions,
  duplicateOf,
  fitKind,
  isDirty,
  mergeTargets,
  settleDraft,
  sortCategories,
} from "./model.ts";

const cat = (over: Partial<Category> = {}): Category => ({
  id: "c1",
  name: "Groceries",
  group: "Food",
  kind: "expense",
  variability: "flexible",
  rollover: false,
  emoji: "",
  disabled: false,
  ...over,
});

describe("sortCategories", () => {
  it("orders by group, then name, ignoring case", () => {
    const sorted = sortCategories([
      cat({ id: "a", name: "Books", group: "Lifestyle" }),
      cat({ id: "b", name: "gym", group: "Health" }),
      cat({ id: "c", name: "Bus", group: "Transport" }),
      cat({ id: "d", name: "Pets", group: "Lifestyle" }),
      cat({ id: "e", name: "Dentist", group: "Health" }),
    ]);
    expect(sorted.map((c) => c.id)).toEqual(["e", "b", "a", "d", "c"]);
  });
});

describe("fitKind", () => {
  it("clears budget type and rollover for income and transfers", () => {
    expect(fitKind(cat({ kind: "income", variability: "fixed", rollover: true }))).toMatchObject({
      variability: null,
      rollover: false,
    });
    expect(
      fitKind(cat({ kind: "transfer", variability: "flexible", rollover: true })),
    ).toMatchObject({
      variability: null,
      rollover: false,
    });
  });

  it("gives an expense a budget type", () => {
    expect(fitKind(cat({ variability: null })).variability).toBe("flexible");
    expect(fitKind(cat({ variability: "fixed" })).variability).toBe("fixed");
  });
});

describe("duplicateOf", () => {
  const all = [cat(), cat({ id: "c2", name: "Gym", group: "Health" })];

  it("matches a name and group ignoring case and spaces", () => {
    expect(duplicateOf(cat({ id: "new", name: "  groceries ", group: "food" }), all)).toBe("Food");
  });

  it("allows the same name in another group and the category itself", () => {
    expect(duplicateOf(cat({ id: "new", group: "Home" }), all)).toBeNull();
    expect(duplicateOf(cat(), all)).toBeNull();
  });
});

describe("settleDraft", () => {
  it("trims and reuses the casing of an existing group", () => {
    const settled = settleDraft(cat({ name: " Snacks ", group: " food " }), [cat()]);
    expect(settled).toMatchObject({ name: "Snacks", group: "Food" });
  });
});

describe("renaming", () => {
  it("pins the icon the old name resolved to", () => {
    const settled = settleDraft(cat({ name: "Supermarket" }), [cat()]);
    expect(settled.emoji).toBe("cart");
  });

  it("keeps an icon that is already pinned and an unchanged name", () => {
    expect(settleDraft(cat({ name: "Supermarket", emoji: "bag" }), [cat()]).emoji).toBe("bag");
    expect(settleDraft(cat(), [cat()]).emoji).toBe("");
  });

  it("leaves new categories alone", () => {
    expect(settleDraft(cat({ id: "n", name: "Snacks" }), [cat()]).emoji).toBe("");
  });
});

describe("isDirty", () => {
  it("compares the draft with the saved category", () => {
    expect(isDirty(cat(), cat())).toBe(false);
    expect(isDirty(cat(), cat({ name: "Food" }))).toBe(true);
  });
});

describe("countTransactions", () => {
  it("counts transactions per category", () => {
    const counts = countTransactions([
      { categoryId: "a" },
      { categoryId: "a" },
      { categoryId: "b" },
      { categoryId: null },
    ]);
    expect([counts.get("a"), counts.get("b"), counts.get("z")]).toEqual([2, 1, undefined]);
  });
});

describe("mergeTargets", () => {
  it("lists other categories of the same type, sorted by group then name", () => {
    const from = cat({ id: "from", name: "Pets", group: "Lifestyle" });
    const targets = mergeTargets(from, [
      from,
      cat({ id: "z", name: "Zoo", group: "Lifestyle" }),
      cat({ id: "p", name: "Pay", group: "Income", kind: "income" }),
      cat({ id: "t", name: "Move", group: "Transfers", kind: "transfer" }),
      cat({ id: "b", name: "Bus", group: "Transport" }),
      cat({ id: "a", name: "Books", group: "Lifestyle" }),
    ]);
    expect(targets.map((c) => c.id)).toEqual(["a", "z", "b"]);
  });
});
