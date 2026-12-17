import { describe, expect, it } from "vitest";
import { objectName } from "./objectName.ts";

describe("objectName", () => {
  it("does not echo an unknown category id", () => {
    const data = { categories: [], transactions: [], accounts: [] };
    expect(objectName({ kind: "category", id: "nope" }, data)).toBe("Category not found");
  });
});
