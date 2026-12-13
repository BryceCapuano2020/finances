import { describe, expect, it } from "vitest";
import { isVenmo, venmoPerson } from "./venmo.ts";

describe("venmoPerson", () => {
  it.each([
    ["VENMO PAYMENT RILEY CHEN", "Riley Chen"],
    ["Venmo * Riley Chen", "Riley Chen"],
    ["VENMO PAYMENT 1234567890 RILEY CHEN", "Riley Chen"],
    ["RILEY CHEN VENMO", "Riley Chen"],
    ["VENMO CASHOUT SAM O'BRIEN-LEE", "Sam O'Brien-Lee"],
  ])("reads %s", (raw, name) => {
    expect(venmoPerson(raw)).toBe(name);
  });

  it.each(["VENMO PAYMENT 1234567890", "VENMO CASHOUT", "VENMO", "Corner Cafe", ""])(
    "finds no person in %j",
    (raw) => {
      expect(venmoPerson(raw)).toBeNull();
    },
  );
});

describe("isVenmo", () => {
  it("matches the word Venmo in the description", () => {
    expect(isVenmo("VENMO PAYMENT RILEY CHEN")).toBe(true);
    expect(isVenmo("Corner Cafe")).toBe(false);
  });
});
