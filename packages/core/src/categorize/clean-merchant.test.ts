import { describe, expect, it } from "vitest";
import { cleanMerchant } from "./clean-merchant.ts";

describe("cleanMerchant", () => {
  it.each([
    ["Visaconnectcornercafe", "Visaconnectcornercafe"],
    ["VISACONNECTCORNERCAFE", "Visaconnectcornercafe"],
    ["SQ *LANTERN CAFE", "Lantern Cafe"],
    ["POS Pine Hardware", "Pine Hardware"],
    ["Posh Salon", "Posh Salon"],
    ["Purchasepoint Books", "Purchasepoint Books"],
  ])("never splits a glued word: %s shows as %s", (raw, shown) => {
    expect(cleanMerchant(raw)).toBe(shown);
  });

  it("strips processor prefixes", () => {
    expect(cleanMerchant("SQ *LANTERN CAFE")).toBe("Lantern Cafe");
    expect(cleanMerchant("TST* Harbor Ramen")).toBe("Harbor Ramen");
    expect(cleanMerchant("POS Pine Hardware")).toBe("Pine Hardware");
    expect(cleanMerchant("ACH Utility Co")).toBe("Utility Co");
    expect(cleanMerchant("Purchase Corner Market")).toBe("Corner Market");
  });

  it("leaves a clean mixed-case name alone", () => {
    expect(cleanMerchant("Corner Market")).toBe("Corner Market");
    expect(cleanMerchant("Posh Salon")).toBe("Posh Salon");
  });

  it("keeps the original when stripping leaves nothing", () => {
    expect(cleanMerchant("Visaconnect")).toBe("Visaconnect");
  });

  it.each([
    ["JORDAN EXAMPLE", "Jordan Example"],
    ["Withdrawal to Example Savings XXXXXXX1234", "Withdrawal to Example Savings"],
    ["Transfer to Example Checking (...1234)", "Transfer to Example Checking"],
    ["Deposit from Example Savings xxxx5678", "Deposit from Example Savings"],
    ["ATM WITHDRAWAL", "ATM Withdrawal"],
    ["ACH EXAMPLE PAYROLL", "Example Payroll"],
    ["SAMPLE HOLDINGS LLC", "Sample Holdings LLC"],
    ["WITHDRAWAL TO EXAMPLE SAVINGS XXXXXXX1234", "Withdrawal to Example Savings"],
    ["TO THE BANK OF EXAMPLE AT HOME", "To the Bank of Example at Home"],
    ["Box 12 Store", "Box 12 Store"],
    ["NORTHSIDE CLIMBING SF", "Northside Climbing SF"],
    ["northside climbing sf", "Northside Climbing SF"],
    ["HARBOR BAGELS NYC #12", "Harbor Bagels NYC #12"],
    ["PINE TAQUERIA LA", "Pine Taqueria LA"],
    ["EXAMPLE PARTNERS LLP", "Example Partners LLP"],
    ["EXAMPLE FREIGHT UK.", "Example Freight UK."],
    ["LA PINE TAQUERIA", "La Pine Taqueria"],
    ["CASA DE LA ROSA", "Casa De La Rosa"],
    ["ABOUT US COFFEE", "About Us Coffee"],
    ["DROP IN", "Drop in"],
  ])("cleans %s", (raw, expected) => {
    expect(cleanMerchant(raw)).toBe(expected);
  });
});
