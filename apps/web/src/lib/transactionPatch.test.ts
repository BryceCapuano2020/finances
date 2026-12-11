import { describe, expect, it } from "vitest";
import { buildPatch } from "./transactionPatch.ts";

const orig = { categoryId: "food" as string | null, notes: "a", reviewed: false };

describe("buildPatch", () => {
  it("sends only changed fields", () => {
    expect(buildPatch(orig, { categoryId: "food", notes: "b", reviewed: false })).toEqual({
      notes: "b",
    });
    expect(buildPatch(orig, { categoryId: "rent", notes: "a", reviewed: true })).toEqual({
      categoryId: "rent",
      reviewed: true,
    });
  });
  it("clears a category with null", () => {
    expect(buildPatch(orig, { categoryId: "", notes: "a", reviewed: false })).toEqual({
      categoryId: null,
    });
  });
  it("does not clear what is already empty", () => {
    expect(
      buildPatch({ ...orig, categoryId: null }, { categoryId: "", notes: "a", reviewed: false }),
    ).toEqual({});
  });
  it("is empty when nothing changed", () => {
    expect(buildPatch(orig, { categoryId: "food", notes: "a", reviewed: false })).toEqual({});
  });
});
