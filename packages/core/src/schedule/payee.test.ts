import { describe, expect, it } from "vitest";
import { normalizePayee, payeeMatches } from "./payee.ts";

describe("normalizePayee", () => {
  it.each([
    ["SQ *Blue Door #12", "blue door"],
    ["TST* Blue Door, LLC", "blue door"],
    ["PAYPAL *BLUE DOOR 00412", "blue door"],
    ["Blue Door Inc.", "blue door"],
    ["Streambox.com", "streambox"],
    ["7-Eleven", "7 eleven"],
    ["GC*0042", "gc 0042"],
  ])("reads %s as %s", (name, plain) => {
    expect(normalizePayee(name)).toBe(plain);
  });
});

describe("payeeMatches", () => {
  it("matches a renamed merchant by its original name", () => {
    expect(
      payeeMatches(["Blue Door"], { merchant: "Cafe", sourceMerchant: "BLUE DOOR" } as never),
    ).toBe(true);
  });
});
