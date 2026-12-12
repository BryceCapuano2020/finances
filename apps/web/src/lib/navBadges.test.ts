import { describe, expect, it } from "vitest";
import { navBadges } from "./navBadges.ts";

describe("navBadges", () => {
  it("shows review on Transactions and rule chores on Rules", () => {
    expect(navBadges(12, { genericMerchants: 4, duplicateRules: 2, uncategorized: 1 })).toEqual({
      "/transactions": 12,
      "/rules": 6,
    });
  });
  it("omits zero counts", () => {
    expect(navBadges(0, { genericMerchants: 0, duplicateRules: 0, uncategorized: 0 })).toEqual({});
  });
});
