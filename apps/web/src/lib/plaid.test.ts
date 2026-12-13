import { describe, expect, it } from "vitest";
import { attentionCount, fedLabel, itemState } from "./plaid.ts";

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

describe("attentionCount", () => {
  const ok = (source: "plaid" | "snaptrade" | "monarch", good = true) => ({
    source,
    startedAt: "2030-12-10T07:00:00Z",
    finishedAt: "2030-12-10T07:00:10Z",
    ok: good,
    counts: {},
  });
  const items = [item(null), item(null), item("ITEM_LOGIN_REQUIRED")];

  it("counts every bank row when the bank sync failed", () => {
    expect(attentionCount(items, { plaid: ok("plaid", false) }, new Set())).toBe(3);
  });
  it("counts only broken items when the sync is fine", () => {
    expect(attentionCount(items, { plaid: ok("plaid") }, new Set())).toBe(1);
  });
  it("counts a failed source but never Monarch", () => {
    expect(attentionCount([], { snaptrade: ok("snaptrade", false) }, new Set())).toBe(1);
    expect(attentionCount([], { monarch: ok("monarch", false) }, new Set())).toBe(0);
  });
  it("counts stale institutions", () => {
    expect(attentionCount([item(null)], {}, new Set(["Bank"]))).toBe(1);
  });
});
