import type { Category, Snapshot } from "@finances/core";
import { describe, expect, it } from "vitest";
import type { Params } from "../context.ts";
import { categoryViews } from "./index.ts";

const category = (id: string, over: Partial<Category> = {}): Category => ({
  id,
  name: "Groceries",
  group: "Food",
  kind: "expense",
  variability: "flexible",
  rollover: false,
  emoji: "",
  disabled: false,
  ...over,
});

const snapshot = {
  accounts: [],
  categories: [
    category("pay", { name: "Paychecks", group: "Income", kind: "income", variability: null }),
    category("dine", { name: "Restaurants", rollover: true, emoji: "coffee" }),
    category("shop", { disabled: true }),
  ],
  transactions: [{ categoryId: "shop" }, { categoryId: "shop" }, { categoryId: null }],
} as unknown as Snapshot;

const view = (name: string, params: Params = {}) =>
  categoryViews[name]?.({ snapshot, today: "2030-01-15" }, params) as Record<string, any>;

describe("categories", () => {
  it("lists groups and names in order with what web's table shows", () => {
    expect(view("categories").groups).toEqual([
      {
        title: "Food",
        rows: [
          {
            id: "shop",
            name: "Groceries",
            icon: "cart",
            details: ["Expense", "Flex"],
            count: "2",
            countLabel: "2 transactions",
            hidden: true,
            canMerge: true,
          },
          {
            id: "dine",
            name: "Restaurants",
            icon: "coffee",
            details: ["Expense", "Flex", "Rollover"],
            count: "0",
            countLabel: "0 transactions",
            hidden: false,
            canMerge: true,
          },
        ],
      },
      {
        title: "Income",
        rows: [expect.objectContaining({ id: "pay", details: ["Income"], canMerge: false })],
      },
    ]);
  });
});

describe("categoryEditor", () => {
  it("starts a new category blank and cannot save it", () => {
    const made = view("categoryEditor");
    expect(made.title).toBe("New category");
    expect(made.draft).toEqual({
      name: "",
      group: "",
      kind: "expense",
      variability: "flexible",
      rollover: false,
      hidden: false,
    });
    expect(made.canSave).toBe(false);
    expect(made.targets).toEqual([]);
    expect(made.groups).toEqual(["Food", "Income"]);
  });

  it("says where a name is taken", () => {
    const made = view("categoryEditor", { name: " restaurants ", group: "food" });
    expect(made.taken).toBe("Already in Food");
    expect(made.canSave).toBe(false);
  });

  it("merges only into the same type", () => {
    const made = view("categoryEditor", { id: "shop" });
    expect(made.canSave).toBe(true);
    expect(made.targets).toEqual([
      { id: "dine", name: "Restaurants", group: "Food", icon: "coffee" },
    ]);
    expect(view("categoryEditor", { id: "pay" }).targets).toEqual([]);
  });

  it("says when the category is gone", () => {
    expect(view("categoryEditor", { id: "nope" }).found).toBe(false);
  });
});
