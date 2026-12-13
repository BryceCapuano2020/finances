import { describe, expect, it } from "vitest";
import { cleanMerchant } from "./clean-merchant.ts";

describe("cleanMerchant", () => {
  it("strips the visaconnect prefix and title-cases a glued name", () => {
    expect(cleanMerchant("Visaconnectcornercafe")).toBe("Cornercafe");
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
});
