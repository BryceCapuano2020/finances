import { describe, expect, it } from "vitest";
import { navBadges } from "./navBadges.ts";

describe("navBadges", () => {
  it("shows review on Review and rule chores on Rules", () => {
    expect(navBadges(12, { genericMerchants: 4, duplicateRules: 2, uncategorized: 1 })).toEqual({
      "/review": 12,
      "/settings/rules": 6,
    });
  });
  it("omits zero counts", () => {
    expect(navBadges(0, { genericMerchants: 0, duplicateRules: 0, uncategorized: 0 })).toEqual({});
  });
});
