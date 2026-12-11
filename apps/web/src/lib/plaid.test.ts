import { describe, expect, it } from "vitest";
import { itemState } from "./plaid.ts";

const item = (error: string | null) => ({
  itemId: "1",
  institutionName: "Bank",
  error,
  createdAt: "2030-12-01T00:00:00Z",
});

describe("itemState", () => {
  it("is healthy without an error", () => {
    expect(itemState(item(null))).toEqual({ label: "Healthy", tone: "pos" });
  });
  it("shows the error text", () => {
    expect(itemState(item("ITEM_LOGIN_REQUIRED"))).toEqual({
      label: "ITEM_LOGIN_REQUIRED",
      tone: "neg",
    });
  });
});
