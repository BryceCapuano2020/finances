import { describe, expect, it } from "vitest";
import { fedLabel, itemState } from "./plaid.ts";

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
  it("names a login error as a reconnect", () => {
    expect(itemState(item("ITEM_LOGIN_REQUIRED"))).toEqual({
      label: "Reconnect needed",
      tone: "neg",
    });
  });
  it("names an institution outage", () => {
    expect(itemState(item("INSTITUTION_DOWN"))).toEqual({ label: "Bank down", tone: "neg" });
  });
  it("never shows a raw code", () => {
    expect(itemState(item("SOME_NEW_CODE"))).toEqual({ label: "Error", tone: "neg" });
  });
});

describe("fedLabel", () => {
  it("counts open accounts", () => {
    expect(fedLabel([{ name: "A" }, { name: "B" }])).toEqual({ text: "2 accounts", title: "A, B" });
  });
  it("counts closed accounts too", () => {
    expect(fedLabel([{ name: "A" }, { name: "B", closedOn: "2030-01-01" }]).text).toBe(
      "1 account, 1 closed",
    );
  });
  it("shows only the closed count when none are open", () => {
    expect(fedLabel([{ name: "B", closedOn: "2030-01-01" }]).text).toBe("1 closed");
  });
  it("is empty without accounts", () => {
    expect(fedLabel([]).text).toBe("");
  });
});
