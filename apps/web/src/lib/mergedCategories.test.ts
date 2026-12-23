import { describe, expect, it } from "vitest";
import { inMergedCategory, recordMerge } from "./mergedCategories.ts";

describe("a row in a merged category", () => {
  recordMerge("dining", "food");
  const row = { categoryId: "dining", splits: [{ categoryId: "dining" }] };

  it("shows the category it was merged into", () => {
    expect(inMergedCategory(row, [{ id: "food" }])).toEqual({
      categoryId: "food",
      splits: [{ categoryId: "food" }],
    });
  });

  it("keeps its own once the merge is undone anywhere", () => {
    expect(inMergedCategory(row, [{ id: "food" }, { id: "dining" }])).toEqual(row);
  });
});
