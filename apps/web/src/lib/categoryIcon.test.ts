import { describe, expect, it } from "vitest";
import { categoryIconKey } from "./categoryIcon.ts";

describe("categoryIconKey", () => {
  it("maps names and groups to icons", () => {
    expect(categoryIconKey("Rent", "Housing")).toBe("home");
    expect(categoryIconKey("Restaurants", "Food")).toBe("utensils");
    expect(categoryIconKey("Shopping", "Lifestyle")).toBe("bag");
    expect(categoryIconKey("Groceries", "Food")).toBe("cart");
    expect(categoryIconKey("Gas & electric", "Housing")).toBe("zap");
    expect(categoryIconKey("Utilities", "Bills")).toBe("zap");
    expect(categoryIconKey("Public transit", "Transport")).toBe("car");
    expect(categoryIconKey("Coffee shops", "Food")).toBe("coffee");
    expect(categoryIconKey("Other", "Other")).toBe("other");
  });
  it("prefers the name over the group and has a default", () => {
    expect(categoryIconKey("Groceries", "Housing")).toBe("cart");
    expect(categoryIconKey("Mystery", "Unknown")).toBe("tag");
    expect(categoryIconKey("", "")).toBe("tag");
  });
});
