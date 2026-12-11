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

  it("never maps rentals to gas and maps childcare to Child Care", () => {
    expect(defaultCategoryName("TRAVEL_RENTAL_CARS")).toBe("Taxi & Ride Shares");
    expect(defaultCategoryName("GENERAL_SERVICES_CHILDCARE")).toBe("Child Care");
  });

  it("does not guess for primaries that cover unrelated things", () => {
    expect(defaultCategoryName("TRANSPORTATION_BIKES_AND_SCOOTERS")).toBeUndefined();
    expect(defaultCategoryName("GENERAL_SERVICES_STORAGE")).toBeUndefined();
    expect(defaultCategoryName("RENT_AND_UTILITIES_WATER_SOFTENER")).toBeUndefined();
    expect(
      defaultCategoryName("GOVERNMENT_AND_NON_PROFIT_OTHER_GOVERNMENT_AND_NON_PROFIT"),
    ).toBeUndefined();
  });

  it("returns undefined for unknown codes", () => {
    expect(defaultCategoryName("MADE_UP")).toBeUndefined();
  });

  it("lists every default category once", () => {
    expect(DEFAULT_CATEGORY_NAMES).toContain("Uncategorized");
    expect(new Set(DEFAULT_CATEGORY_NAMES).size).toBe(DEFAULT_CATEGORY_NAMES.length);
  });
});
