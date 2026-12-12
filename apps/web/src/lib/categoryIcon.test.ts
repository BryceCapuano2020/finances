import { DEFAULT_CATEGORY_NAMES } from "@finances/core";
import { describe, expect, it } from "vitest";
import { categoryIconKey } from "./categoryIcon.ts";

const EXTRA = ["Miscellaneous", "Other", "Streaming", "Public transit", "Coffee shops"];

describe("categoryIconKey", () => {
  it("maps names and groups to fitting icons", () => {
    expect(categoryIconKey("Rent", "Housing")).toBe("home");
    expect(categoryIconKey("Restaurants", "Food")).toBe("utensils");
    expect(categoryIconKey("Shopping", "Lifestyle")).toBe("bag");
    expect(categoryIconKey("Groceries", "Food")).toBe("cart");
    expect(categoryIconKey("Gas & electric", "Housing")).toBe("zap");
    expect(categoryIconKey("Gifts", "")).toBe("gift");
    expect(categoryIconKey("Miscellaneous", "")).toBe("shapes");
    expect(categoryIconKey("Other", "Other")).toBe("other");
  });
  it("falls back by group and then to a default", () => {
    expect(categoryIconKey("Hardware", "Housing")).toBe("home");
    expect(categoryIconKey("Mystery", "Unknown")).toBe("tag");
  });
  it("maps the common default category names", () => {
    const names = [
      "Auto Expenses",
      "Auto Maintenance",
      "Auto Payment",
      "Business Income",
      "Garbage",
      "Fun Money",
      "Furniture & Housewares",
      "Child Activities",
      "Student Loans",
      "Dentist",
      "Fitness",
      "Financial & Legal Services",
      "Car Insurance",
      "Check",
      "Balance Adjustments",
      "Restaurants & Bars",
    ];
    for (const name of names) expect(categoryIconKey(name, "group"), name).not.toBe("tag");
  });
  it("gives every known category its own icon except Other", () => {
    const names = [
      ...new Set([...DEFAULT_CATEGORY_NAMES, ...EXTRA].map((n) => n.toLowerCase())),
    ].filter((n) => n !== "other");
    const keys = names.map((n) => categoryIconKey(n, ""));
    const seen = new Map<string, string>();
    for (const [i, key] of keys.entries()) {
      const name = names[i] ?? "";
      expect(seen.get(key), `${name} shares ${key} with ${seen.get(key)}`).toBeUndefined();
      seen.set(key, name);
    }
  });
});
