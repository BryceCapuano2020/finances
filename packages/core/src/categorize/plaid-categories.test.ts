import { describe, expect, it } from "vitest";
import { DEFAULT_CATEGORY_NAMES, defaultCategoryName } from "./plaid-categories.ts";

describe("defaultCategoryName", () => {
  it("prefers the detailed code", () => {
    expect(defaultCategoryName("TRANSPORTATION_GAS")).toBe("Gas");
    expect(defaultCategoryName("FOOD_AND_DRINK_COFFEE")).toBe("Coffee Shops");
  });

  it("falls back to the primary code", () => {
    expect(defaultCategoryName("FOOD_AND_DRINK_VENDING_MACHINES")).toBe("Restaurants");
    expect(defaultCategoryName("TRAVEL_FLIGHTS")).toBe("Travel & Vacation");
  });

  it("returns undefined for unknown codes", () => {
    expect(defaultCategoryName("MADE_UP")).toBeUndefined();
  });

  it("lists every default category once", () => {
    expect(DEFAULT_CATEGORY_NAMES).toContain("Uncategorized");
    expect(new Set(DEFAULT_CATEGORY_NAMES).size).toBe(DEFAULT_CATEGORY_NAMES.length);
  });
});
