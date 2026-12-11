import { describe, expect, it } from "vitest";
import { itemState } from "./plaid.ts";

describe("itemState", () => {
  it("is healthy when ok", () => {
    expect(itemState({ id: "1", institutionName: "Bank", status: "ok" })).toEqual({
      label: "Healthy",
      tone: "pos",
      reconnect: false,
    });
  });
  it("asks to reconnect on a login error", () => {
    expect(itemState({ id: "1", institutionName: "Bank", status: "login_required" })).toEqual({
      label: "Login required",
      tone: "neg",
      reconnect: true,
    });
  });
  it("shows the error text otherwise", () => {
    expect(
      itemState({ id: "1", institutionName: "Bank", status: "error", error: "Institution down" }),
    ).toEqual({ label: "Institution down", tone: "neg", reconnect: false });
  });
});
