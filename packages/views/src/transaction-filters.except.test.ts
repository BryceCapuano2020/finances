import { describe, expect, it } from "vitest";
import {
  containsQuery,
  exceptLabel,
  isEmptyQuery,
  knownIdsOnly,
  mergeQuery,
  moveMode,
  queryParams,
  undoMerge,
} from "./transaction-filters.ts";

const options = [
  { name: "Groceries", ids: ["c1"] },
  { name: "Joint", ids: ["a1", "a2"] },
  { name: "Fuel", ids: ["c2"] },
];

describe("except filters", () => {
  it("is a query of its own and reaches the api", () => {
    const q = { exceptCategoryIds: ["c1", ""], exceptMerchants: ["Cafe"] };
    expect(isEmptyQuery(q)).toBe(false);
    expect(queryParams(q).toString()).toBe(
      "exceptCategoryId=c1&exceptCategoryId=&exceptMerchant=Cafe",
    );
  });

  it("names one pick and counts more", () => {
    expect(exceptLabel(["c1"], options)).toBe("Not Groceries");
    expect(exceptLabel(["a1", "a2"], options)).toBe("Not Joint");
    expect(exceptLabel(["c1", "c2"], options)).toBe("Not 2");
    expect(exceptLabel(["gone"], options)).toBe("Not 1");
  });

  it("moves the picks to the other mode", () => {
    expect(moveMode({ categoryIds: ["c1"] }, "category", "except")).toEqual({
      exceptCategoryIds: ["c1"],
    });
    expect(moveMode({ exceptTagIds: ["t"], text: "x" }, "tag", "only")).toEqual({
      tagIds: ["t"],
      text: "x",
    });
  });

  it("keeps the picks of the mode asked for when both are set", () => {
    const both = { categoryIds: ["a"], exceptCategoryIds: ["b"] };
    expect(moveMode(both, "category", "only")).toEqual({ categoryIds: ["a"] });
    expect(moveMode({ exceptCategoryIds: ["b"] }, "category", "except")).toEqual({
      exceptCategoryIds: ["b"],
    });
  });

  it("applies and takes back a saved except list", () => {
    const saved = { exceptAccountIds: ["a1"] };
    const merged = mergeQuery({ exceptAccountIds: ["a2"] }, saved);
    expect(containsQuery(merged.query, saved)).toBe(true);
    expect(undoMerge(merged.query, merged.undo)).toEqual({ exceptAccountIds: ["a2"] });
  });

  it("keeps uncategorized and merchants, drops ids that are gone", () => {
    const known = {
      accountIds: new Set<string>(),
      categoryIds: new Set([""]),
      tagIds: new Set<string>(),
    };
    expect(
      knownIdsOnly(
        { exceptCategoryIds: ["", "gone"], exceptTagIds: ["gone"], merchants: ["Cafe"] },
        known,
      ),
    ).toEqual({ exceptCategoryIds: [""], merchants: ["Cafe"] });
  });
});
