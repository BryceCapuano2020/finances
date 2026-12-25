import { describe, expect, it } from "vitest";
import { isVenmo, venmoPerson, venmoRow } from "./venmo.ts";

describe("venmoPerson", () => {
  it.each([
    ["VENMO PAYMENT RILEY CHEN", "Riley Chen"],
    ["Venmo * Riley Chen", "Riley Chen"],
    ["VENMO PAYMENT 1234567890 RILEY CHEN", "Riley Chen"],
    ["RILEY CHEN VENMO", "Riley Chen"],
    ["VENMO CASHOUT SAM O'BRIEN-LEE", "Sam O'Brien-Lee"],
    ["VENMO PAYMENT ZOË SAMPLE", "Zoë Sample"],
    ["VENMO PAYMENT ÉMILE O’SAMPLE", "Émile O’Sample"],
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

describe("venmoRow", () => {
  it("reads a live Venmo account row by institution, person from the merchant", () => {
    expect(
      venmoRow(
        { merchant: "Jordan Lee", rawDescription: "Dinner split", notes: "" },
        "Venmo - Personal",
      ),
    ).toEqual({ person: "Jordan Lee", memo: "Dinner split" });
  });

  it("takes the memo from notes when the description repeats the person", () => {
    expect(
      venmoRow(
        { merchant: "Jordan Lee", rawDescription: "jordan lee", notes: "Concert tickets" },
        "Venmo",
      ),
    ).toEqual({ person: "Jordan Lee", memo: "Concert tickets" });
  });

  it("has no memo when nothing differs from the person", () => {
    expect(
      venmoRow({ merchant: "Jordan Lee", rawDescription: "Jordan Lee" }, "Venmo - Personal"),
    ).toEqual({ person: "Jordan Lee", memo: null });
  });

  it("still reads a bank row that names Venmo in the description", () => {
    expect(
      venmoRow({ merchant: "Venmo", rawDescription: "VENMO PAYMENT RILEY CHEN" }, "Example Bank"),
    ).toEqual({ person: "Riley Chen", memo: null });
  });

  it("splits a merchant that holds the name and a quoted note", () => {
    expect(
      venmoRow({ merchant: 'Friend A "Dinner"', rawDescription: "" }, "Venmo - Personal"),
    ).toEqual({ person: "Friend A", memo: "Dinner" });
  });

  it("drops the repeated name and quotes from an older description", () => {
    expect(
      venmoRow({ merchant: "Friend A", rawDescription: 'Friend A "Dinner"' }, "Venmo - Personal"),
    ).toEqual({ person: "Friend A", memo: "Dinner" });
  });

  it("ignores other rows", () => {
    expect(
      venmoRow({ merchant: "Corner Cafe", rawDescription: "CORNER CAFE" }, "Example Bank"),
    ).toBeNull();
  });
});

describe("bank trailer text", () => {
  it.each([
    "VENMO PAYMENT 1000000000 WEB ID: 2000000000",
    "VENMO CASHOUT PPD ID: 2000000000",
    "VENMO PAYMENT CCD ID 2000000000",
    "VENMO DES:PAYMENT ID:1000000000 INDN:ALEX DOE CO ID:2000000000 WEB",
  ])("is never read as a person in %s", (raw) => {
    expect(venmoPerson(raw)).toBeNull();
  });

  it("leaves the name in front of it", () => {
    expect(venmoPerson("VENMO PAYMENT RILEY CHEN WEB ID: 2000000000")).toBe("Riley Chen");
  });
});
