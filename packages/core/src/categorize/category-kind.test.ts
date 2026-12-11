import { describe, expect, it } from "vitest";
import { category } from "../insights/testkit.ts";
import { isTransfer } from "./category-kind.ts";

describe("isTransfer", () => {
  it("is true only for transfer categories", () => {
    expect(isTransfer(category({ id: "x", kind: "transfer" }))).toBe(true);
    expect(isTransfer(category({ id: "x", kind: "expense" }))).toBe(false);
    expect(isTransfer(undefined)).toBe(false);
  });
});
