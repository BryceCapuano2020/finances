import type { Category } from "@finances/core";
import { describe, expect, it } from "vitest";
import {
  asMerchant,
  displayName,
  filterCategories,
  initials,
  needsCheck,
  rowTitle,
} from "./merchant.ts";

describe("initials", () => {
  it("takes up to two capitals", () => {
    expect(initials("Corner Market")).toBe("CM");
    expect(initials("bluebird coffee shop")).toBe("BC");
    expect(initials("Payroll")).toBe("P");
    expect(initials("  ")).toBe("?");
    expect(initials("Venmo - Personal")).toBe("VP");
  });
});

describe("needsCheck", () => {
  it("flags low and unknown confidence only", () => {
    expect(needsCheck("low")).toBe(true);
    expect(needsCheck("unknown")).toBe(true);
    expect(needsCheck("medium")).toBe(false);
    expect(needsCheck("very_high")).toBe(false);
    expect(needsCheck(undefined)).toBe(false);
  });
});

const c = (id: string, name: string, group: string, disabled = false): Category => ({
  id,
  name,
  group,
  kind: "expense",
  variability: null,
  rollover: false,
  emoji: "",
  disabled,
});
const all = [
  c("a", "Groceries", "Food"),
  c("b", "Restaurants", "Food"),
  c("c", "Rent", "Housing"),
  c("d", "Old", "Food", true),
];

describe("filterCategories", () => {
  it("matches name or group, ignores disabled, keeps order", () => {
    expect(filterCategories(all, "").map((x) => x.id)).toEqual(["a", "b", "c"]);
    expect(filterCategories(all, "rest").map((x) => x.id)).toEqual(["b"]);
    expect(filterCategories(all, "food").map((x) => x.id)).toEqual(["a", "b"]);
    expect(filterCategories(all, "zzz")).toEqual([]);
  });

  it("ranks a name that starts with the text above one that contains it", () => {
    const list = [c("x", "Coffee shops", "Food"), c("y", "Shopping", "Lifestyle")];
    expect(filterCategories(list, "shop").map((x) => x.id)).toEqual(["y", "x"]);
  });
});

describe("rowTitle", () => {
  it("shows the person for a Venmo row", () => {
    expect(
      rowTitle({ merchant: asMerchant("Venmo"), rawDescription: "VENMO PAYMENT RILEY CHEN" }),
    ).toEqual({
      title: "Riley Chen",
      memo: null,
      venmo: true,
    });
  });

  it("keeps the merchant when no person is found or the row is not Venmo", () => {
    expect(rowTitle({ merchant: asMerchant("Venmo"), rawDescription: "VENMO CASHOUT" })).toEqual({
      title: "Venmo",
      memo: null,
      venmo: false,
    });
    expect(
      rowTitle({ merchant: asMerchant("Corner Cafe"), rawDescription: "CORNER CAFE 12" }),
    ).toEqual({
      title: "Corner Cafe",
      memo: null,
      venmo: false,
    });
  });

  it("reads a live Venmo account row: person from the merchant, memo under it", () => {
    expect(
      rowTitle(
        { merchant: asMerchant("Jordan Lee"), rawDescription: "Dinner split", notes: "" },
        "Venmo - Personal",
      ),
    ).toEqual({ title: "Jordan Lee", memo: "Dinner split", venmo: true });
  });
});

describe("rowTitle cleaning", () => {
  it("never cuts the front off a glued merchant name", () => {
    expect(
      rowTitle({ merchant: asMerchant("Visaconnectcornercafe"), rawDescription: "" }).title,
    ).toBe("Visaconnectcornercafe");
  });
});

describe("displayName", () => {
  const accounts = [
    { id: "a1", institution: "Example Bank" },
    { id: "a2", institution: "Venmo - Personal" },
  ];
  const tx = (merchant: string, rawDescription: string, accountId = "a1") => ({
    merchant: asMerchant(merchant),
    rawDescription,
    accountId,
  });

  it("names the person behind a Venmo payment", () => {
    expect(displayName(tx("Venmo", "VENMO PAYMENT RILEY CHEN"), accounts)).toBe("Riley Chen");
    expect(displayName(tx("Jordan Lee", "Dinner split", "a2"), accounts)).toBe("Jordan Lee");
  });

  it("cleans other merchants", () => {
    expect(displayName(tx("Corner Cafe", "CORNER CAFE 12"), accounts)).toBe("Corner Cafe");
  });
});
